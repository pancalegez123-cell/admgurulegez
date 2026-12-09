import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { normalizeDailyPlans } from '../src/types/paud.ts';
import type {
  AiBackupStatus,
  AiFailoverMode,
  AiProviderType,
  AssessmentEntry,
  AttendanceRecord,
  AttendanceStatus,
  ChecklistDevelopmentLevel,
  ConnectionSettingsPublicView,
  DailyLessonPlan,
  LessonModule,
  MediaFileRecord,
  SemesterReport,
  Student,
  SupabaseTestResult,
  TeacherProfile,
  TelegramChannelConfig,
  WorkspaceSnapshot,
  WorshipAchievement,
  WorshipCategory,
  WorshipItem,
  WorshipRecord,
} from '../src/types/paud.ts';
import {
  deriveChecklistIdsFromLevels,
  normalizeChecklistIds,
  normalizeChecklistLevels,
} from '../src/data/cpPaud2025Checklist.ts';
import { createDefaultWorshipItems, createSeedWorkspace } from './seedData.ts';
import {
  getEffectiveSupabaseConfig,
  restoreAiConfigFromBackup,
  restoreTelegramConfigFromBackup,
  validateHttpsUrl,
  type StoredAiConfig,
  type StoredAiEntry,
} from './config.ts';

const LOCAL_STORE_PATH = path.resolve(process.cwd(), '.data', 'paud_store.json');
const WORSHIP_FALLBACK_PATH = path.resolve(process.cwd(), '.data', 'worship_fallback.json');
const MODULE_DAILY_FALLBACK_PATH = path.resolve(process.cwd(), '.data', 'module_daily_fallback.json');
const EXTENDED_FALLBACK_PATH = path.resolve(process.cwd(), '.data', 'extended_fields_fallback.json');

export function getSupabaseUrl(): string | undefined {
  return getEffectiveSupabaseConfig().url;
}

export function getSupabaseAnonKey(): string | undefined {
  return getEffectiveSupabaseConfig().anonKey;
}

export function getSupabaseServiceKey(): string | undefined {
  return getEffectiveSupabaseConfig().serviceRoleKey;
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceKey() || getSupabaseAnonKey();
  return Boolean(url && key);
}

const REQUIRED_SUPABASE_TABLES = [
  'teacher_profiles',
  'students',
  'attendance_records',
  'lesson_modules',
  'assessments',
  'semester_reports',
  'media_files',
] as const;

export async function testSupabaseConnection(input: {
  url?: string;
  anonKey?: string;
  serviceRoleKey?: string;
}): Promise<SupabaseTestResult> {
  const saved = getEffectiveSupabaseConfig();
  const rawUrl = (input.url?.trim() || saved.url || '').trim();
  const anonKey = (input.anonKey?.trim() || saved.anonKey || '').trim();
  const serviceKey = (input.serviceRoleKey?.trim() || saved.serviceRoleKey || '').trim();

  const urlCheck = validateHttpsUrl(rawUrl);
  if (!urlCheck.valid || !urlCheck.normalized) {
    return {
      ok: false,
      authReachable: false,
      databaseReachable: false,
      tablesChecked: [],
      message: urlCheck.error || 'URL Supabase tidak valid.',
    };
  }

  if (!anonKey && !serviceKey) {
    return {
      ok: false,
      authReachable: false,
      databaseReachable: false,
      tablesChecked: [],
      message: 'Isi minimal Supabase Anon Key atau Service Role Key untuk menguji koneksi.',
    };
  }

  let authReachable = false;
  try {
    const authRes = await fetch(`${urlCheck.normalized}/auth/v1/settings`, {
      headers: {
        apikey: anonKey || serviceKey,
      },
    });
    authReachable = authRes.ok;
  } catch {
    authReachable = false;
  }

  const clientKey = serviceKey || anonKey;
  const client = createClient(urlCheck.normalized, clientKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tablesChecked: Array<{ name: string; exists: boolean }> = [];
  let missingCount = 0;
  let fatalDbMessage = '';

  for (const table of REQUIRED_SUPABASE_TABLES) {
    const { error } = await client.from(table).select('id', { count: 'exact', head: true });
    if (!error) {
      tablesChecked.push({ name: table, exists: true });
    } else {
      const msg = error.message || '';
      if (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        msg.toLowerCase().includes('could not find the table') ||
        msg.toLowerCase().includes('does not exist')
      ) {
        tablesChecked.push({ name: table, exists: false });
        missingCount++;
      } else if (msg.toLowerCase().includes('invalid api key') || error.code === '401') {
        fatalDbMessage = 'Kunci API Supabase tidak cocok dengan URL proyek tersebut.';
        tablesChecked.push({ name: table, exists: false });
      } else {
        tablesChecked.push({ name: table, exists: true });
      }
    }
  }

  if (fatalDbMessage) {
    return {
      ok: false,
      authReachable,
      databaseReachable: false,
      tablesChecked,
      message: fatalDbMessage,
    };
  }

  const databaseReachable = tablesChecked.some((t) => t.exists);
  if (!authReachable) {
    return {
      ok: false,
      authReachable: false,
      databaseReachable,
      tablesChecked,
      message: 'Server Supabase Auth tidak merespons atau Anon Key belum cocok.',
    };
  }

  if (missingCount > 0) {
    return {
      ok: false,
      authReachable,
      databaseReachable: true,
      tablesChecked,
      message: `Koneksi Auth berhasil, namun ${missingCount} tabel belum dibuat. Jalankan skrip supabase/schema.sql di SQL Editor Supabase.`,
    };
  }

  return {
    ok: true,
    authReachable: true,
    databaseReachable: true,
    tablesChecked,
    message: 'Koneksi Supabase Auth dan seluruh 7 tabel database siap digunakan.',
  };
}

export function createSupabaseForRequest(accessToken?: string): SupabaseClient | null {
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceKey();
  const anonKey = getSupabaseAnonKey();
  const key = serviceKey || anonKey;
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global:
      !serviceKey && accessToken
        ? {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        : undefined,
  });
}

export async function resolveOwnerContext(authHeader?: string): Promise<{
  ownerId: string;
  email: string;
  accessToken?: string;
}> {
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  if (isSupabaseConfigured()) {
    const supabase = createSupabaseForRequest(token);
    if (supabase && token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data.user) {
        return {
          ownerId: data.user.id,
          email: data.user.email || '',
          accessToken: token,
        };
      }
      throw new Error('UNAUTHORIZED');
    }
    if (getSupabaseUrl() && getSupabaseAnonKey()) {
      throw new Error('UNAUTHORIZED');
    }
  }

  return {
    ownerId: 'preview-teacher',
    email: 'ratna.sari@tkharapan.sch.id',
  };
}

// ---------- Local JSON Preview Store ----------

async function readLocalStore(): Promise<Record<string, WorkspaceSnapshot>> {
  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf-8');
    return JSON.parse(raw) as Record<string, WorkspaceSnapshot>;
  } catch {
    return {};
  }
}

async function writeLocalStore(data: Record<string, WorkspaceSnapshot>): Promise<void> {
  await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

async function getOrInitLocalWorkspace(ownerId: string, email: string): Promise<WorkspaceSnapshot> {
  const all = await readLocalStore();
  if (!all[ownerId]) {
    all[ownerId] = createSeedWorkspace(ownerId, email);
    await writeLocalStore(all);
    return all[ownerId];
  }
  let changed = false;
  if (!Array.isArray(all[ownerId].worshipItems)) {
    all[ownerId].worshipItems = createDefaultWorshipItems(ownerId);
    changed = true;
  }
  if (!Array.isArray(all[ownerId].worshipRecords)) {
    all[ownerId].worshipRecords = [];
    changed = true;
  }
  if (Array.isArray(all[ownerId].modules)) {
    const normalizedModules = all[ownerId].modules.map((mod) => {
      if (Array.isArray(mod.dailyPlans) && mod.dailyPlans.length === 5) {
        return {
          ...mod,
          dailyPlans: normalizeDailyPlans(mod.dailyPlans, mod),
        };
      }
      changed = true;
      return {
        ...mod,
        dailyPlans: normalizeDailyPlans(mod.dailyPlans, mod),
      };
    });
    all[ownerId].modules = normalizedModules;
  }
  if (Array.isArray(all[ownerId].reports)) {
    all[ownerId].reports = all[ownerId].reports.map((rep) => {
      const levels = normalizeChecklistLevels(rep.cpChecklistLevels, rep.cpChecklistIds);
      const ids = deriveChecklistIdsFromLevels(levels);
      return {
        ...rep,
        cpChecklistLevels: levels,
        cpChecklistIds: ids,
      };
    });
  }
  if (changed) {
    await writeLocalStore(all);
  }
  return all[ownerId];
}

async function saveLocalWorkspace(ownerId: string, snapshot: WorkspaceSnapshot): Promise<void> {
  const all = await readLocalStore();
  all[ownerId] = snapshot;
  await writeLocalStore(all);
}

// ---------- Server Fallback Store for Worship Tables (before SQL migration) ----------

interface WorshipFallbackBucket {
  items: WorshipItem[];
  records: WorshipRecord[];
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function readAllWorshipFallback(): Promise<Record<string, WorshipFallbackBucket>> {
  try {
    const raw = await fs.readFile(WORSHIP_FALLBACK_PATH, 'utf-8');
    return JSON.parse(raw) as Record<string, WorshipFallbackBucket>;
  } catch {
    return {};
  }
}

async function writeAllWorshipFallback(data: Record<string, WorshipFallbackBucket>): Promise<void> {
  await fs.mkdir(path.dirname(WORSHIP_FALLBACK_PATH), { recursive: true });
  await fs.writeFile(WORSHIP_FALLBACK_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

async function getOrInitWorshipFallback(ownerId: string): Promise<WorshipFallbackBucket> {
  const all = await readAllWorshipFallback();
  if (!all[ownerId]) {
    all[ownerId] = {
      items: createDefaultWorshipItems(ownerId).map((item) => ({
        ...item,
        id: crypto.randomUUID(),
      })),
      records: [],
    };
    await writeAllWorshipFallback(all);
  }
  return all[ownerId];
}

async function saveWorshipFallback(ownerId: string, bucket: WorshipFallbackBucket): Promise<void> {
  const all = await readAllWorshipFallback();
  all[ownerId] = bucket;
  await writeAllWorshipFallback(all);
}

// ---------- Server Fallback Store for Lesson Module 5-Day Plans ----------

function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
  columnName: string
): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const col = columnName.toLowerCase();
  if ((error.code === '42703' || error.code === 'PGRST204') && msg.includes(col)) {
    return true;
  }
  return (
    msg.includes(col) &&
    (msg.includes('does not exist') ||
      msg.includes('schema cache') ||
      msg.includes('could not find'))
  );
}

const BUKU_INDUK_STUDENT_SQL_COLUMNS = [
  'citizenship',
  'siblings_biological',
  'siblings_step',
  'siblings_adopted',
  'home_language',
  'weight_kg',
  'height_cm',
  'blood_type',
  'past_illnesses',
  'living_arrangement',
  'distance_to_school',
  'father_education',
  'mother_education',
  'guardian_name',
  'guardian_relation',
  'guardian_education',
  'guardian_job',
] as const;

function isAnyMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
  columns: readonly string[]
): boolean {
  return columns.some((col) => isMissingColumnError(error, col));
}

async function readAllModuleDailyFallback(): Promise<
  Record<string, Record<string, DailyLessonPlan[]>>
> {
  try {
    const raw = await fs.readFile(MODULE_DAILY_FALLBACK_PATH, 'utf-8');
    return JSON.parse(raw) as Record<string, Record<string, DailyLessonPlan[]>>;
  } catch {
    return {};
  }
}

async function writeAllModuleDailyFallback(
  data: Record<string, Record<string, DailyLessonPlan[]>>
): Promise<void> {
  await fs.mkdir(path.dirname(MODULE_DAILY_FALLBACK_PATH), { recursive: true });
  await fs.writeFile(MODULE_DAILY_FALLBACK_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

async function getModuleDailyFallbackMap(
  ownerId: string
): Promise<Record<string, DailyLessonPlan[]>> {
  const all = await readAllModuleDailyFallback();
  return all[ownerId] ?? {};
}

async function saveModuleDailyFallback(
  ownerId: string,
  moduleId: string,
  dailyPlans: DailyLessonPlan[]
): Promise<void> {
  const all = await readAllModuleDailyFallback();
  if (!all[ownerId]) all[ownerId] = {};
  all[ownerId][moduleId] = dailyPlans;
  await writeAllModuleDailyFallback(all);
}

async function deleteModuleDailyFallback(ownerId: string, moduleId: string): Promise<void> {
  const all = await readAllModuleDailyFallback();
  if (all[ownerId] && moduleId in all[ownerId]) {
    delete all[ownerId][moduleId];
    await writeAllModuleDailyFallback(all);
  }
}

// ---------- Server Fallback Store for Extended Profile/Student/Report Fields ----------

interface ExtendedFieldsBucket {
  profile?: Record<string, unknown>;
  students?: Record<string, Record<string, unknown>>;
  reports?: Record<string, Record<string, unknown>>;
}

async function readAllExtendedFallback(): Promise<Record<string, ExtendedFieldsBucket>> {
  try {
    const raw = await fs.readFile(EXTENDED_FALLBACK_PATH, 'utf-8');
    return JSON.parse(raw) as Record<string, ExtendedFieldsBucket>;
  } catch {
    return {};
  }
}

async function writeAllExtendedFallback(data: Record<string, ExtendedFieldsBucket>): Promise<void> {
  await fs.mkdir(path.dirname(EXTENDED_FALLBACK_PATH), { recursive: true });
  await fs.writeFile(EXTENDED_FALLBACK_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

async function getExtendedFallbackBucket(ownerId: string): Promise<ExtendedFieldsBucket> {
  const all = await readAllExtendedFallback();
  return all[ownerId] ?? {};
}

async function saveExtendedProfileFallback(ownerId: string, ext: Record<string, unknown>): Promise<void> {
  const all = await readAllExtendedFallback();
  if (!all[ownerId]) all[ownerId] = {};
  all[ownerId].profile = ext;
  await writeAllExtendedFallback(all);
}

async function saveExtendedStudentFallback(
  ownerId: string,
  studentId: string,
  ext: Record<string, unknown>
): Promise<void> {
  const all = await readAllExtendedFallback();
  if (!all[ownerId]) all[ownerId] = {};
  if (!all[ownerId].students) all[ownerId].students = {};
  all[ownerId].students![studentId] = ext;
  await writeAllExtendedFallback(all);
}

async function deleteExtendedStudentFallback(ownerId: string, studentId: string): Promise<void> {
  const all = await readAllExtendedFallback();
  if (all[ownerId]?.students && studentId in all[ownerId].students!) {
    delete all[ownerId].students![studentId];
    await writeAllExtendedFallback(all);
  }
}

async function saveExtendedReportFallback(
  ownerId: string,
  reportKey: string,
  ext: Record<string, unknown>
): Promise<void> {
  const all = await readAllExtendedFallback();
  if (!all[ownerId]) all[ownerId] = {};
  if (!all[ownerId].reports) all[ownerId].reports = {};
  all[ownerId].reports![reportKey] = ext;
  await writeAllExtendedFallback(all);
}

function asExtObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function pickStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : val !== null && val !== undefined ? String(val) : fallback;
}

function pickOptId(val: unknown): string | null {
  if (typeof val === 'string' && val.trim()) return val.trim();
  return null;
}

function pickOptIdList(arrVal: unknown, singleVal?: unknown, max = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(arrVal)) {
    for (const item of arrVal) {
      if (typeof item === 'string' && item.trim() && !seen.has(item.trim())) {
        seen.add(item.trim());
        out.push(item.trim());
        if (out.length >= max) break;
      }
    }
  }
  if (out.length === 0 && typeof singleVal === 'string' && singleVal.trim()) {
    out.push(singleVal.trim());
  }
  return out;
}

function extractProfileExtended(payload: Partial<TeacherProfile>, existing?: Partial<TeacherProfile>): Record<string, unknown> {
  return {
    schoolAddress: payload.schoolAddress ?? existing?.schoolAddress ?? '',
    schoolAddressLine2: payload.schoolAddressLine2 ?? existing?.schoolAddressLine2 ?? '',
    reportPlace: payload.reportPlace ?? existing?.reportPlace ?? '',
    teacherNip: payload.teacherNip ?? existing?.teacherNip ?? '',
    headmasterNip: payload.headmasterNip ?? existing?.headmasterNip ?? '',
    headmasterNip2: payload.headmasterNip2 ?? existing?.headmasterNip2 ?? '',
    logoFileId: payload.logoFileId !== undefined ? payload.logoFileId : (existing?.logoFileId ?? null),
    letterheadFileId:
      payload.letterheadFileId !== undefined
        ? payload.letterheadFileId
        : (existing?.letterheadFileId ?? null),
  };
}

function extractStudentExtended(payload: Partial<Student>): Record<string, unknown> {
  return {
    nik: payload.nik ?? '',
    nipd: payload.nipd ?? '',
    birthPlace: payload.birthPlace ?? '',
    religion: payload.religion ?? '',
    childOrder: payload.childOrder ?? '',
    totalSiblings: payload.totalSiblings ?? '',
    fatherName: payload.fatherName ?? '',
    motherName: payload.motherName ?? '',
    parentPhone: payload.parentPhone ?? '',
    fatherJob: payload.fatherJob ?? '',
    motherJob: payload.motherJob ?? '',
    parentAddress: payload.parentAddress ?? '',
    parentDistrict: payload.parentDistrict ?? '',
    parentCity: payload.parentCity ?? '',
    parentProvince: payload.parentProvince ?? '',
    parentPostalCode: payload.parentPostalCode ?? '',
    citizenship: payload.citizenship ?? '',
    siblingsBiological: payload.siblingsBiological ?? '',
    siblingsStep: payload.siblingsStep ?? '',
    siblingsAdopted: payload.siblingsAdopted ?? '',
    homeLanguage: payload.homeLanguage ?? '',
    weightKg: payload.weightKg ?? '',
    heightCm: payload.heightCm ?? '',
    bloodType: payload.bloodType ?? '',
    pastIllnesses: payload.pastIllnesses ?? '',
    livingArrangement: payload.livingArrangement ?? '',
    distanceToSchool: payload.distanceToSchool ?? '',
    fatherEducation: payload.fatherEducation ?? '',
    motherEducation: payload.motherEducation ?? '',
    guardianName: payload.guardianName ?? '',
    guardianRelation: payload.guardianRelation ?? '',
    guardianEducation: payload.guardianEducation ?? '',
    guardianJob: payload.guardianJob ?? '',
  };
}

function extractStudentBukuIndukSqlColumns(payload: Partial<Student>): Record<string, string> {
  return {
    citizenship: payload.citizenship ?? 'WNI',
    siblings_biological: payload.siblingsBiological ?? '',
    siblings_step: payload.siblingsStep ?? '',
    siblings_adopted: payload.siblingsAdopted ?? '',
    home_language: payload.homeLanguage ?? '',
    weight_kg: payload.weightKg ?? '',
    height_cm: payload.heightCm ?? '',
    blood_type: payload.bloodType ?? '',
    past_illnesses: payload.pastIllnesses ?? '',
    living_arrangement: payload.livingArrangement ?? '',
    distance_to_school: payload.distanceToSchool ?? '',
    father_education: payload.fatherEducation ?? '',
    mother_education: payload.motherEducation ?? '',
    guardian_name: payload.guardianName ?? '',
    guardian_relation: payload.guardianRelation ?? '',
    guardian_education: payload.guardianEducation ?? '',
    guardian_job: payload.guardianJob ?? '',
  };
}

function extractReportExtended(payload: Partial<SemesterReport>): Record<string, unknown> {
  const agamaIds = pickOptIdList(payload.photoAgamaFileIds, payload.photoAgamaFileId);
  const jatiDiriIds = pickOptIdList(payload.photoJatiDiriFileIds, payload.photoJatiDiriFileId);
  const steamIds = pickOptIdList(payload.photoSteamFileIds, payload.photoSteamFileId);
  const p5Ids = pickOptIdList(payload.photoP5FileIds, payload.photoP5FileId);
  const cpChecklistLevels = normalizeChecklistLevels(
    payload.cpChecklistLevels,
    payload.cpChecklistIds
  );
  const cpChecklistIds = deriveChecklistIdsFromLevels(cpChecklistLevels);
  return {
    narrativeP5: payload.narrativeP5 ?? '',
    heightCm: payload.heightCm ?? '',
    heightNote: payload.heightNote ?? '',
    weightKg: payload.weightKg ?? '',
    weightNote: payload.weightNote ?? '',
    photoAgamaFileId: agamaIds[0] ?? null,
    photoJatiDiriFileId: jatiDiriIds[0] ?? null,
    photoSteamFileId: steamIds[0] ?? null,
    photoP5FileId: p5Ids[0] ?? null,
    photoAgamaFileIds: agamaIds,
    photoJatiDiriFileIds: jatiDiriIds,
    photoSteamFileIds: steamIds,
    photoP5FileIds: p5Ids,
    cpChecklistIds,
    cpChecklistLevels,
  };
}

// ---------- Row Mappers for Supabase ----------

function mapProfileRow(
  row: Record<string, unknown>,
  fallbackExt?: Record<string, unknown>
): TeacherProfile {
  const ext = { ...fallbackExt, ...asExtObj(row.extended_data) };
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    email: String(row.email ?? ''),
    teacherName: String(row.teacher_name ?? ''),
    schoolName: String(row.school_name ?? ''),
    npsn: String(row.npsn ?? ''),
    headmasterName: String(row.headmaster_name ?? ''),
    classGroup: String(row.class_group ?? ''),
    activeSemester: String(row.active_semester ?? 'Semester 1 (Ganjil)'),
    academicYear: String(row.academic_year ?? '2026/2027'),
    schoolAddress: pickStr(ext.schoolAddress),
    schoolAddressLine2: pickStr(ext.schoolAddressLine2),
    reportPlace: pickStr(ext.reportPlace),
    teacherNip: pickStr(ext.teacherNip),
    headmasterNip: pickStr(ext.headmasterNip),
    headmasterNip2: pickStr(ext.headmasterNip2),
    logoFileId: pickOptId(ext.logoFileId),
    letterheadFileId: pickOptId(ext.letterheadFileId),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapStudentRow(
  row: Record<string, unknown>,
  fallbackExt?: Record<string, unknown>
): Student {
  const ext = { ...fallbackExt, ...asExtObj(row.extended_data) };
  const pickSqlOrExt = (sqlCol: string, extKey: string, defaultVal = ''): string => {
    if (sqlCol in row && row[sqlCol] !== null && row[sqlCol] !== undefined) {
      const s = pickStr(row[sqlCol]);
      if (s || !pickStr(ext[extKey])) return s || defaultVal;
    }
    return pickStr(ext[extKey], defaultVal);
  };
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    fullName: String(row.full_name ?? ''),
    nickname: String(row.nickname ?? ''),
    gender: (row.gender === 'P' ? 'P' : 'L') as 'L' | 'P',
    birthDate: String(row.birth_date ?? ''),
    ageGroup: String(row.age_group ?? '5-6 Tahun'),
    parentName: String(row.parent_name ?? ''),
    specialNotes: String(row.special_notes ?? ''),
    photoFileId: row.photo_file_id ? String(row.photo_file_id) : null,
    nik: pickStr(ext.nik),
    nipd: pickStr(ext.nipd),
    birthPlace: pickStr(ext.birthPlace),
    religion: pickStr(ext.religion),
    childOrder: pickStr(ext.childOrder),
    totalSiblings: pickStr(ext.totalSiblings),
    fatherName: pickStr(ext.fatherName),
    motherName: pickStr(ext.motherName),
    parentPhone: pickStr(ext.parentPhone),
    fatherJob: pickStr(ext.fatherJob),
    motherJob: pickStr(ext.motherJob),
    parentAddress: pickStr(ext.parentAddress),
    parentDistrict: pickStr(ext.parentDistrict),
    parentCity: pickStr(ext.parentCity),
    parentProvince: pickStr(ext.parentProvince),
    parentPostalCode: pickStr(ext.parentPostalCode),
    citizenship: pickSqlOrExt('citizenship', 'citizenship'),
    siblingsBiological: pickSqlOrExt('siblings_biological', 'siblingsBiological'),
    siblingsStep: pickSqlOrExt('siblings_step', 'siblingsStep'),
    siblingsAdopted: pickSqlOrExt('siblings_adopted', 'siblingsAdopted'),
    homeLanguage: pickSqlOrExt('home_language', 'homeLanguage'),
    weightKg: pickSqlOrExt('weight_kg', 'weightKg'),
    heightCm: pickSqlOrExt('height_cm', 'heightCm'),
    bloodType: pickSqlOrExt('blood_type', 'bloodType'),
    pastIllnesses: pickSqlOrExt('past_illnesses', 'pastIllnesses'),
    livingArrangement: pickSqlOrExt('living_arrangement', 'livingArrangement'),
    distanceToSchool: pickSqlOrExt('distance_to_school', 'distanceToSchool'),
    fatherEducation: pickSqlOrExt('father_education', 'fatherEducation'),
    motherEducation: pickSqlOrExt('mother_education', 'motherEducation'),
    guardianName: pickSqlOrExt('guardian_name', 'guardianName'),
    guardianRelation: pickSqlOrExt('guardian_relation', 'guardianRelation'),
    guardianEducation: pickSqlOrExt('guardian_education', 'guardianEducation'),
    guardianJob: pickSqlOrExt('guardian_job', 'guardianJob'),
    isActive: row.is_active !== false,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapAttendanceRow(row: Record<string, unknown>): AttendanceRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    studentId: String(row.student_id),
    date: String(row.date),
    status: String(row.status) as AttendanceStatus,
    arrivalNote: String(row.arrival_note ?? ''),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapModuleRow(row: Record<string, unknown>): LessonModule {
  const base = {
    title: String(row.title ?? ''),
    subtopic: String(row.subtopic ?? ''),
    materials: String(row.materials ?? ''),
    sparkQuestions: String(row.spark_questions ?? ''),
    openingSteps: String(row.opening_steps ?? ''),
    coreUnderstand: String(row.core_understand ?? ''),
    coreApply: String(row.core_apply ?? ''),
    coreReflect: String(row.core_reflect ?? ''),
    closingSteps: String(row.closing_steps ?? ''),
  };
  const rawDaily = Array.isArray(row.daily_plans)
    ? (row.daily_plans as Partial<DailyLessonPlan>[])
    : undefined;

  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    title: base.title,
    subtopic: base.subtopic,
    ageGroup: String(row.age_group ?? '5-6 Tahun'),
    weekLabel: String(row.week_label ?? ''),
    dateRange: String(row.date_range ?? ''),
    dplDimensions: Array.isArray(row.dpl_dimensions) ? (row.dpl_dimensions as string[]) : [],
    cpElements: Array.isArray(row.cp_elements) ? (row.cp_elements as string[]) : [],
    learningObjectives: Array.isArray(row.learning_objectives)
      ? (row.learning_objectives as string[])
      : [],
    pedagogyModel: String(row.pedagogy_model ?? ''),
    materials: base.materials,
    sparkQuestions: base.sparkQuestions,
    openingSteps: base.openingSteps,
    coreUnderstand: base.coreUnderstand,
    coreApply: base.coreApply,
    coreReflect: base.coreReflect,
    closingSteps: base.closingSteps,
    assessmentPlan: String(row.assessment_plan ?? ''),
    dailyPlans: normalizeDailyPlans(rawDaily, base),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapAssessmentRow(row: Record<string, unknown>): AssessmentEntry {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    studentId: String(row.student_id),
    moduleId: row.module_id ? String(row.module_id) : null,
    semester: String(row.semester ?? 'Semester 1 (Ganjil)'),
    observedDate: String(row.observed_date ?? ''),
    instrumentType: String(row.instrument_type) as AssessmentEntry['instrumentType'],
    cpElement: String(row.cp_element ?? ''),
    dplDimensions: Array.isArray(row.dpl_dimensions) ? (row.dpl_dimensions as string[]) : [],
    title: String(row.title ?? ''),
    observationNotes: String(row.observation_notes ?? ''),
    childQuote: String(row.child_quote ?? ''),
    checklistStatus: (row.checklist_status === 'Muncul' || row.checklist_status === 'Belum Muncul'
      ? row.checklist_status
      : '') as AssessmentEntry['checklistStatus'],
    teacherAnalysis: String(row.teacher_analysis ?? ''),
    attachmentFileIds: Array.isArray(row.attachment_file_ids)
      ? (row.attachment_file_ids as string[])
      : [],
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapReportRow(
  row: Record<string, unknown>,
  fallbackExt?: Record<string, unknown>
): SemesterReport {
  const ext = { ...fallbackExt, ...asExtObj(row.extended_data) };
  const cpChecklistLevels = normalizeChecklistLevels(ext.cpChecklistLevels, ext.cpChecklistIds);
  const cpChecklistIds = deriveChecklistIdsFromLevels(cpChecklistLevels);
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    studentId: String(row.student_id),
    semester: String(row.semester),
    academicYear: String(row.academic_year),
    narrativeAgama: String(row.narrative_agama ?? ''),
    narrativeJatiDiri: String(row.narrative_jati_diri ?? ''),
    narrativeLiterasiSteam: String(row.narrative_literasi_steam ?? ''),
    narrativeP5: pickStr(ext.narrativeP5),
    reflectionParents: String(row.reflection_parents ?? ''),
    heightCm: pickStr(ext.heightCm),
    heightNote: pickStr(ext.heightNote),
    weightKg: pickStr(ext.weightKg),
    weightNote: pickStr(ext.weightNote),
    photoAgamaFileId: pickOptIdList(ext.photoAgamaFileIds, ext.photoAgamaFileId)[0] ?? null,
    photoJatiDiriFileId: pickOptIdList(ext.photoJatiDiriFileIds, ext.photoJatiDiriFileId)[0] ?? null,
    photoSteamFileId: pickOptIdList(ext.photoSteamFileIds, ext.photoSteamFileId)[0] ?? null,
    photoP5FileId: pickOptIdList(ext.photoP5FileIds, ext.photoP5FileId)[0] ?? null,
    photoAgamaFileIds: pickOptIdList(ext.photoAgamaFileIds, ext.photoAgamaFileId),
    photoJatiDiriFileIds: pickOptIdList(ext.photoJatiDiriFileIds, ext.photoJatiDiriFileId),
    photoSteamFileIds: pickOptIdList(ext.photoSteamFileIds, ext.photoSteamFileId),
    photoP5FileIds: pickOptIdList(ext.photoP5FileIds, ext.photoP5FileId),
    cpChecklistIds: cpChecklistIds.length > 0 ? cpChecklistIds : normalizeChecklistIds(ext.cpChecklistIds),
    cpChecklistLevels,
    status: row.status === 'final' ? 'final' : 'draf',
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapFileRow(row: Record<string, unknown>): MediaFileRecord {
  const tgFileId = row.telegram_file_id ? String(row.telegram_file_id) : null;
  let channelId = row.telegram_channel_id ? String(row.telegram_channel_id) : null;
  if (!channelId && tgFileId?.startsWith('mtproto:')) {
    const parts = tgFileId.split(':');
    if (parts.length >= 3 && parts[1]) {
      channelId = parts[1];
    }
  }
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    studentId: row.student_id ? String(row.student_id) : null,
    moduleId: row.module_id ? String(row.module_id) : null,
    assessmentId: row.assessment_id ? String(row.assessment_id) : null,
    category: String(row.category) as MediaFileRecord['category'],
    fileName: String(row.file_name ?? ''),
    mimeType: String(row.mime_type ?? 'application/octet-stream'),
    fileSize: Number(row.file_size ?? 0),
    storageProvider: row.storage_provider === 'telegram' ? 'telegram' : 'preview_local',
    telegramFileId: tgFileId,
    telegramMessageId: row.telegram_message_id ? Number(row.telegram_message_id) : null,
    telegramChannelId: channelId,
    telegramChannelLabel: row.telegram_channel_label ? String(row.telegram_channel_label) : null,
    localPath: row.local_path ? String(row.local_path) : null,
    caption: String(row.caption ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapWorshipItemRow(row: Record<string, unknown>): WorshipItem {
  const rawCategory = String(row.category ?? 'sholat');
  const category: WorshipCategory =
    rawCategory === 'doa' || rawCategory === 'hafalan' ? rawCategory : 'sholat';
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    category,
    title: String(row.title ?? ''),
    targetNote: String(row.target_note ?? ''),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: row.is_active !== false,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapWorshipRecordRow(row: Record<string, unknown>): WorshipRecord {
  const rawAch = String(row.achievement ?? 'BSH');
  const achievement = (
    ['BB', 'MB', 'BSH', 'BSB'].includes(rawAch) ? rawAch : 'BSH'
  ) as WorshipAchievement;
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    studentId: String(row.student_id),
    worshipItemId: String(row.worship_item_id),
    recordedDate: String(row.recorded_date ?? ''),
    semester: String(row.semester ?? 'Semester 1 (Ganjil)'),
    achievement,
    teacherNote: String(row.teacher_note ?? ''),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

// ---------- Unified Data Access API ----------

export async function getWorkspaceSnapshot(
  ownerId: string,
  email: string,
  accessToken?: string
): Promise<WorkspaceSnapshot> {
  if (!isSupabaseConfigured()) {
    return getOrInitLocalWorkspace(ownerId, email);
  }

  const supabase = createSupabaseForRequest(accessToken)!;

  let { data: profileRow, error: profileErr } = await supabase
    .from('teacher_profiles')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (profileErr) throw new Error(profileErr.message);

  if (!profileRow) {
    const { data: inserted, error: insertErr } = await supabase
      .from('teacher_profiles')
      .insert({
        owner_id: ownerId,
        email,
        teacher_name: email ? email.split('@')[0] : 'Guru PAUD',
        school_name: 'Satuan PAUD',
        class_group: 'Kelompok B (5-6 Tahun)',
        active_semester: 'Semester 1 (Ganjil)',
        academic_year: '2026/2027',
      })
      .select('*')
      .single();
    if (insertErr) throw new Error(insertErr.message);
    profileRow = inserted;
  }

  const [
    studentsRes,
    attendanceRes,
    modulesRes,
    moduleDailyColCheckRes,
    assessmentsRes,
    reportsRes,
    filesRes,
    worshipItemsRes,
    worshipRecordsRes,
  ] = await Promise.all([
    supabase.from('students').select('*').eq('owner_id', ownerId).order('created_at', { ascending: true }),
    supabase.from('attendance_records').select('*').eq('owner_id', ownerId),
    supabase.from('lesson_modules').select('*').eq('owner_id', ownerId).order('updated_at', { ascending: false }),
    supabase.from('lesson_modules').select('daily_plans').eq('owner_id', ownerId).limit(1),
    supabase.from('assessments').select('*').eq('owner_id', ownerId).order('observed_date', { ascending: false }),
    supabase.from('semester_reports').select('*').eq('owner_id', ownerId),
    supabase.from('media_files').select('*').eq('owner_id', ownerId).order('created_at', { ascending: false }),
    supabase
      .from('worship_items')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('worship_records')
      .select('*')
      .eq('owner_id', ownerId)
      .order('recorded_date', { ascending: false }),
  ]);

  for (const res of [studentsRes, attendanceRes, modulesRes, assessmentsRes, reportsRes, filesRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  let moduleDailyStorageMode: 'supabase' | 'server_fallback' = 'supabase';
  if (isMissingColumnError(moduleDailyColCheckRes.error, 'daily_plans')) {
    moduleDailyStorageMode = 'server_fallback';
  }
  const moduleDailyFallbackMap =
    moduleDailyStorageMode === 'server_fallback'
      ? await getModuleDailyFallbackMap(ownerId)
      : {};

  const mappedModules = (modulesRes.data ?? []).map((rawRow) => {
    const mod = mapModuleRow(rawRow as Record<string, unknown>);
    if (moduleDailyStorageMode === 'server_fallback' && moduleDailyFallbackMap[mod.id]) {
      return {
        ...mod,
        dailyPlans: normalizeDailyPlans(moduleDailyFallbackMap[mod.id], mod),
      };
    }
    return mod;
  });

  let worshipItems: WorshipItem[] = [];
  let worshipRecords: WorshipRecord[] = [];
  let worshipStorageMode: 'supabase' | 'server_fallback' = 'supabase';

  if (isMissingTableError(worshipItemsRes.error) || isMissingTableError(worshipRecordsRes.error)) {
    const fb = await getOrInitWorshipFallback(ownerId);
    worshipItems = fb.items;
    worshipRecords = fb.records;
    worshipStorageMode = 'server_fallback';
  } else {
    if (worshipItemsRes.error) throw new Error(worshipItemsRes.error.message);
    if (worshipRecordsRes.error) throw new Error(worshipRecordsRes.error.message);

    worshipItems = (worshipItemsRes.data ?? []).map((r) =>
      mapWorshipItemRow(r as Record<string, unknown>)
    );

    if (worshipItems.length === 0) {
      const defaults = createDefaultWorshipItems(ownerId).map((d) => ({
        owner_id: ownerId,
        category: d.category,
        title: d.title,
        target_note: d.targetNote,
        sort_order: d.sortOrder,
        is_active: d.isActive,
      }));
      const { data: seededRows, error: seedErr } = await supabase
        .from('worship_items')
        .insert(defaults)
        .select('*');
      if (seedErr) throw new Error(seedErr.message);
      worshipItems = (seededRows ?? []).map((r) =>
        mapWorshipItemRow(r as Record<string, unknown>)
      );
    }

    worshipRecords = (worshipRecordsRes.data ?? []).map((r) =>
      mapWorshipRecordRow(r as Record<string, unknown>)
    );
  }

  const extFallback = await getExtendedFallbackBucket(ownerId);

  return {
    profile: mapProfileRow(profileRow as Record<string, unknown>, extFallback.profile),
    students: (studentsRes.data ?? []).map((r) => {
      const rowObj = r as Record<string, unknown>;
      return mapStudentRow(rowObj, extFallback.students?.[String(rowObj.id)]);
    }),
    attendance: (attendanceRes.data ?? []).map((r) => mapAttendanceRow(r as Record<string, unknown>)),
    modules: mappedModules,
    assessments: (assessmentsRes.data ?? []).map((r) => mapAssessmentRow(r as Record<string, unknown>)),
    reports: (reportsRes.data ?? []).map((r) => {
      const rowObj = r as Record<string, unknown>;
      const rKey = `${rowObj.student_id}_${rowObj.semester}_${rowObj.academic_year}`;
      return mapReportRow(
        rowObj,
        extFallback.reports?.[rKey] ?? extFallback.reports?.[String(rowObj.id)]
      );
    }),
    files: (filesRes.data ?? []).map((r) => mapFileRow(r as Record<string, unknown>)),
    worshipItems,
    worshipRecords,
    worshipStorageMode,
    moduleDailyStorageMode,
  };
}

export async function updateTeacherProfile(
  ownerId: string,
  email: string,
  payload: Partial<TeacherProfile>,
  accessToken?: string
): Promise<TeacherProfile> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const ext = extractProfileExtended(payload, ws.profile);
    ws.profile = {
      ...ws.profile,
      teacherName: payload.teacherName ?? ws.profile.teacherName,
      schoolName: payload.schoolName ?? ws.profile.schoolName,
      npsn: payload.npsn ?? ws.profile.npsn,
      headmasterName: payload.headmasterName ?? ws.profile.headmasterName,
      classGroup: payload.classGroup ?? ws.profile.classGroup,
      activeSemester: payload.activeSemester ?? ws.profile.activeSemester,
      academicYear: payload.academicYear ?? ws.profile.academicYear,
      schoolAddress: String(ext.schoolAddress ?? ''),
      schoolAddressLine2: String(ext.schoolAddressLine2 ?? ''),
      reportPlace: String(ext.reportPlace ?? ''),
      teacherNip: String(ext.teacherNip ?? ''),
      headmasterNip: String(ext.headmasterNip ?? ''),
      headmasterNip2: String(ext.headmasterNip2 ?? ''),
      logoFileId: (ext.logoFileId as string | null) ?? null,
      letterheadFileId: (ext.letterheadFileId as string | null) ?? null,
      updatedAt: nowIso,
    };
    await saveLocalWorkspace(ownerId, ws);
    return ws.profile;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const fallbackBucket = await getExtendedFallbackBucket(ownerId);
  const { data: existingRow } = await supabase
    .from('teacher_profiles')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();
  const existingRawExt = asExtObj((existingRow as Record<string, unknown> | null)?.extended_data);
  const existingMapped = existingRow
    ? mapProfileRow(existingRow as Record<string, unknown>, fallbackBucket.profile)
    : undefined;
  const ext = {
    ...asExtObj(fallbackBucket.profile),
    ...existingRawExt,
    ...extractProfileExtended(payload, existingMapped),
  };

  const baseUpdate = {
    teacher_name: payload.teacherName,
    school_name: payload.schoolName,
    npsn: payload.npsn,
    headmaster_name: payload.headmasterName,
    class_group: payload.classGroup,
    active_semester: payload.activeSemester,
    academic_year: payload.academicYear,
    updated_at: nowIso,
  };

  const { data, error } = await supabase
    .from('teacher_profiles')
    .update({ ...baseUpdate, extended_data: ext })
    .eq('owner_id', ownerId)
    .select('*')
    .single();

  if (!error && data) {
    return mapProfileRow(data as Record<string, unknown>, ext);
  }

  if (isMissingColumnError(error, 'extended_data')) {
    const retry = await supabase
      .from('teacher_profiles')
      .update(baseUpdate)
      .eq('owner_id', ownerId)
      .select('*')
      .single();
    if (retry.error) throw new Error(retry.error.message);
    await saveExtendedProfileFallback(ownerId, ext);
    return mapProfileRow(retry.data as Record<string, unknown>, ext);
  }

  throw new Error(error?.message || 'Gagal memperbarui profil satuan.');
}

export async function upsertStudent(
  ownerId: string,
  email: string,
  payload: Omit<Student, 'id' | 'ownerId' | 'createdAt'> & { id?: string },
  accessToken?: string
): Promise<Student> {
  const nowIso = new Date().toISOString();
  const ext = extractStudentExtended(payload);

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    if (payload.id) {
      const idx = ws.students.findIndex((s) => s.id === payload.id);
      if (idx >= 0) {
        ws.students[idx] = { ...ws.students[idx], ...payload };
        await saveLocalWorkspace(ownerId, ws);
        return ws.students[idx];
      }
    }
    const created: Student = {
      id: crypto.randomUUID(),
      ownerId,
      fullName: payload.fullName,
      nickname: payload.nickname,
      gender: payload.gender,
      birthDate: payload.birthDate,
      ageGroup: payload.ageGroup,
      parentName: payload.parentName,
      specialNotes: payload.specialNotes,
      photoFileId: payload.photoFileId ?? null,
      nik: String(ext.nik ?? ''),
      nipd: String(ext.nipd ?? ''),
      birthPlace: String(ext.birthPlace ?? ''),
      religion: String(ext.religion ?? ''),
      childOrder: String(ext.childOrder ?? ''),
      totalSiblings: String(ext.totalSiblings ?? ''),
      fatherName: String(ext.fatherName ?? ''),
      motherName: String(ext.motherName ?? ''),
      parentPhone: String(ext.parentPhone ?? ''),
      fatherJob: String(ext.fatherJob ?? ''),
      motherJob: String(ext.motherJob ?? ''),
      parentAddress: String(ext.parentAddress ?? ''),
      parentDistrict: String(ext.parentDistrict ?? ''),
      parentCity: String(ext.parentCity ?? ''),
      parentProvince: String(ext.parentProvince ?? ''),
      parentPostalCode: String(ext.parentPostalCode ?? ''),
      citizenship: String(ext.citizenship ?? ''),
      siblingsBiological: String(ext.siblingsBiological ?? ''),
      siblingsStep: String(ext.siblingsStep ?? ''),
      siblingsAdopted: String(ext.siblingsAdopted ?? ''),
      homeLanguage: String(ext.homeLanguage ?? ''),
      weightKg: String(ext.weightKg ?? ''),
      heightCm: String(ext.heightCm ?? ''),
      bloodType: String(ext.bloodType ?? ''),
      pastIllnesses: String(ext.pastIllnesses ?? ''),
      livingArrangement: String(ext.livingArrangement ?? ''),
      distanceToSchool: String(ext.distanceToSchool ?? ''),
      fatherEducation: String(ext.fatherEducation ?? ''),
      motherEducation: String(ext.motherEducation ?? ''),
      guardianName: String(ext.guardianName ?? ''),
      guardianRelation: String(ext.guardianRelation ?? ''),
      guardianEducation: String(ext.guardianEducation ?? ''),
      guardianJob: String(ext.guardianJob ?? ''),
      isActive: payload.isActive ?? true,
      createdAt: nowIso,
    };
    ws.students.push(created);
    await saveLocalWorkspace(ownerId, ws);
    return created;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const baseRow = {
    owner_id: ownerId,
    full_name: payload.fullName,
    nickname: payload.nickname,
    gender: payload.gender,
    birth_date: payload.birthDate,
    age_group: payload.ageGroup,
    parent_name: payload.parentName,
    special_notes: payload.specialNotes,
    photo_file_id: payload.photoFileId ?? null,
    is_active: payload.isActive ?? true,
  };
  const bukuIndukSqlCols = extractStudentBukuIndukSqlColumns(payload);
  const rowWithSqlAndExt = { ...baseRow, ...bukuIndukSqlCols, extended_data: ext };
  const rowWithExt = { ...baseRow, extended_data: ext };

  if (payload.id) {
    const { data, error } = await supabase
      .from('students')
      .update(rowWithSqlAndExt)
      .eq('id', payload.id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();
    if (!error && data) {
      return mapStudentRow(data as Record<string, unknown>, ext);
    }
    if (
      isAnyMissingColumnError(error, BUKU_INDUK_STUDENT_SQL_COLUMNS) ||
      isMissingColumnError(error, 'extended_data')
    ) {
      const retryExt = await supabase
        .from('students')
        .update(rowWithExt)
        .eq('id', payload.id)
        .eq('owner_id', ownerId)
        .select('*')
        .single();
      if (!retryExt.error && retryExt.data) {
        return mapStudentRow(retryExt.data as Record<string, unknown>, ext);
      }
      if (isMissingColumnError(retryExt.error, 'extended_data')) {
        const retryBase = await supabase
          .from('students')
          .update(baseRow)
          .eq('id', payload.id)
          .eq('owner_id', ownerId)
          .select('*')
          .single();
        if (retryBase.error) throw new Error(retryBase.error.message);
        await saveExtendedStudentFallback(ownerId, payload.id, ext);
        return mapStudentRow(retryBase.data as Record<string, unknown>, ext);
      }
      throw new Error(retryExt.error?.message || 'Gagal memperbarui data anak.');
    }
    throw new Error(error?.message || 'Gagal memperbarui data anak.');
  }

  const { data, error } = await supabase
    .from('students')
    .insert(rowWithSqlAndExt)
    .select('*')
    .single();
  if (!error && data) {
    return mapStudentRow(data as Record<string, unknown>, ext);
  }
  if (
    isAnyMissingColumnError(error, BUKU_INDUK_STUDENT_SQL_COLUMNS) ||
    isMissingColumnError(error, 'extended_data')
  ) {
    const retryExt = await supabase.from('students').insert(rowWithExt).select('*').single();
    if (!retryExt.error && retryExt.data) {
      return mapStudentRow(retryExt.data as Record<string, unknown>, ext);
    }
    if (isMissingColumnError(retryExt.error, 'extended_data')) {
      const retryBase = await supabase.from('students').insert(baseRow).select('*').single();
      if (retryBase.error) throw new Error(retryBase.error.message);
      const mapped = mapStudentRow(retryBase.data as Record<string, unknown>, ext);
      await saveExtendedStudentFallback(ownerId, mapped.id, ext);
      return mapped;
    }
    throw new Error(retryExt.error?.message || 'Gagal menyimpan data anak.');
  }
  throw new Error(error?.message || 'Gagal menyimpan data anak.');
}

export async function bulkUpsertStudents(
  ownerId: string,
  email: string,
  items: Array<Omit<Student, 'id' | 'ownerId' | 'createdAt'> & { id?: string }>,
  accessToken?: string
): Promise<{ createdCount: number; updatedCount: number; students: Student[] }> {
  const nowIso = new Date().toISOString();
  let createdCount = 0;
  let updatedCount = 0;

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    for (const payload of items) {
      const ext = extractStudentExtended(payload);
      const existingIdx = payload.id ? ws.students.findIndex((s) => s.id === payload.id) : -1;
      if (existingIdx >= 0) {
        const current = ws.students[existingIdx];
        ws.students[existingIdx] = {
          ...current,
          ...payload,
          id: current.id,
          ownerId: current.ownerId,
          createdAt: current.createdAt,
        };
        updatedCount += 1;
      } else {
        const created: Student = {
          id: crypto.randomUUID(),
          ownerId,
          fullName: payload.fullName,
          nickname: payload.nickname,
          gender: payload.gender,
          birthDate: payload.birthDate,
          ageGroup: payload.ageGroup,
          parentName: payload.parentName,
          specialNotes: payload.specialNotes,
          photoFileId: payload.photoFileId ?? null,
          nik: String(ext.nik ?? ''),
          nipd: String(ext.nipd ?? ''),
          birthPlace: String(ext.birthPlace ?? ''),
          religion: String(ext.religion ?? ''),
          childOrder: String(ext.childOrder ?? ''),
          totalSiblings: String(ext.totalSiblings ?? ''),
          fatherName: String(ext.fatherName ?? ''),
          motherName: String(ext.motherName ?? ''),
          parentPhone: String(ext.parentPhone ?? ''),
          fatherJob: String(ext.fatherJob ?? ''),
          motherJob: String(ext.motherJob ?? ''),
          parentAddress: String(ext.parentAddress ?? ''),
          parentDistrict: String(ext.parentDistrict ?? ''),
          parentCity: String(ext.parentCity ?? ''),
          parentProvince: String(ext.parentProvince ?? ''),
          parentPostalCode: String(ext.parentPostalCode ?? ''),
          citizenship: String(ext.citizenship ?? ''),
          siblingsBiological: String(ext.siblingsBiological ?? ''),
          siblingsStep: String(ext.siblingsStep ?? ''),
          siblingsAdopted: String(ext.siblingsAdopted ?? ''),
          homeLanguage: String(ext.homeLanguage ?? ''),
          weightKg: String(ext.weightKg ?? ''),
          heightCm: String(ext.heightCm ?? ''),
          bloodType: String(ext.bloodType ?? ''),
          pastIllnesses: String(ext.pastIllnesses ?? ''),
          livingArrangement: String(ext.livingArrangement ?? ''),
          distanceToSchool: String(ext.distanceToSchool ?? ''),
          fatherEducation: String(ext.fatherEducation ?? ''),
          motherEducation: String(ext.motherEducation ?? ''),
          guardianName: String(ext.guardianName ?? ''),
          guardianRelation: String(ext.guardianRelation ?? ''),
          guardianEducation: String(ext.guardianEducation ?? ''),
          guardianJob: String(ext.guardianJob ?? ''),
          isActive: payload.isActive ?? true,
          createdAt: nowIso,
        };
        ws.students.push(created);
        createdCount += 1;
      }
    }
    await saveLocalWorkspace(ownerId, ws);
    return { createdCount, updatedCount, students: ws.students };
  }

  for (const payload of items) {
    if (payload.id) {
      await upsertStudent(ownerId, email, payload, accessToken);
      updatedCount += 1;
    } else {
      await upsertStudent(ownerId, email, payload, accessToken);
      createdCount += 1;
    }
  }
  const latest = await getWorkspaceSnapshot(ownerId, email, accessToken);
  return { createdCount, updatedCount, students: latest.students };
}

export async function deleteStudentById(
  ownerId: string,
  email: string,
  studentId: string,
  accessToken?: string
): Promise<void> {
  await deleteExtendedStudentFallback(ownerId, studentId);
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    ws.students = ws.students.filter((s) => s.id !== studentId);
    ws.attendance = ws.attendance.filter((a) => a.studentId !== studentId);
    ws.assessments = ws.assessments.filter((a) => a.studentId !== studentId);
    ws.reports = ws.reports.filter((r) => r.studentId !== studentId);
    ws.worshipRecords = (ws.worshipRecords ?? []).filter((r) => r.studentId !== studentId);
    await saveLocalWorkspace(ownerId, ws);
    return;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { error } = await supabase
    .from('students')
    .delete()
    .eq('id', studentId)
    .eq('owner_id', ownerId);
  if (error) throw new Error(error.message);

  // Clean up fallback worship records if present
  const allFb = await readAllWorshipFallback();
  if (allFb[ownerId]) {
    allFb[ownerId].records = allFb[ownerId].records.filter((r) => r.studentId !== studentId);
    await writeAllWorshipFallback(allFb);
  }
}

export async function batchUpdateStudentsStatus(
  ownerId: string,
  email: string,
  studentIds: string[],
  isActive: boolean,
  accessToken?: string
): Promise<{ updatedCount: number; students: Student[] }> {
  const cleanIds = Array.from(
    new Set(studentIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (cleanIds.length === 0) {
    return { updatedCount: 0, students: [] };
  }

  if (!isSupabaseConfigured()) {
    const idSet = new Set(cleanIds);
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    let updatedCount = 0;
    const updatedStudents: Student[] = [];
    ws.students = ws.students.map((st) => {
      if (!idSet.has(st.id)) return st;
      updatedCount += 1;
      const next = { ...st, isActive };
      updatedStudents.push(next);
      return next;
    });
    await saveLocalWorkspace(ownerId, ws);
    return { updatedCount, students: updatedStudents };
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { data, error } = await supabase
    .from('students')
    .update({ is_active: isActive })
    .eq('owner_id', ownerId)
    .in('id', cleanIds)
    .select('*');
  if (error) throw new Error(error.message);

  const allExt = await readAllExtendedFallback();
  const extStudentsMap = allExt[ownerId]?.students ?? {};
  const mapped = (data ?? []).map((row) => {
    const rec = row as Record<string, unknown>;
    return mapStudentRow(rec, extStudentsMap[String(rec.id)]);
  });

  return { updatedCount: mapped.length, students: mapped };
}

export async function batchDeleteStudents(
  ownerId: string,
  email: string,
  studentIds: string[],
  accessToken?: string
): Promise<{ deletedCount: number }> {
  const cleanIds = Array.from(
    new Set(studentIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (cleanIds.length === 0) {
    return { deletedCount: 0 };
  }
  const idSet = new Set(cleanIds);

  const allExt = await readAllExtendedFallback();
  if (allExt[ownerId]?.students) {
    let changed = false;
    for (const sid of cleanIds) {
      if (sid in allExt[ownerId].students!) {
        delete allExt[ownerId].students![sid];
        changed = true;
      }
    }
    if (changed) {
      await writeAllExtendedFallback(allExt);
    }
  }

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const before = ws.students.length;
    ws.students = ws.students.filter((s) => !idSet.has(s.id));
    ws.attendance = ws.attendance.filter((a) => !idSet.has(a.studentId));
    ws.assessments = ws.assessments.filter((a) => !idSet.has(a.studentId));
    ws.reports = ws.reports.filter((r) => !idSet.has(r.studentId));
    ws.worshipRecords = (ws.worshipRecords ?? []).filter((r) => !idSet.has(r.studentId));
    await saveLocalWorkspace(ownerId, ws);
    return { deletedCount: Math.max(0, before - ws.students.length) };
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { data, error } = await supabase
    .from('students')
    .delete()
    .eq('owner_id', ownerId)
    .in('id', cleanIds)
    .select('id');
  if (error) throw new Error(error.message);

  const allFb = await readAllWorshipFallback();
  if (allFb[ownerId]) {
    allFb[ownerId].records = allFb[ownerId].records.filter((r) => !idSet.has(r.studentId));
    await writeAllWorshipFallback(allFb);
  }

  return { deletedCount: Array.isArray(data) ? data.length : cleanIds.length };
}

export async function saveAttendanceBatch(
  ownerId: string,
  email: string,
  date: string,
  entries: Array<{ studentId: string; status: AttendanceStatus; arrivalNote: string }>,
  accessToken?: string
): Promise<AttendanceRecord[]> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const updated: AttendanceRecord[] = [];
    for (const item of entries) {
      const idx = ws.attendance.findIndex(
        (a) => a.studentId === item.studentId && a.date === date
      );
      if (idx >= 0) {
        ws.attendance[idx] = {
          ...ws.attendance[idx],
          status: item.status,
          arrivalNote: item.arrivalNote,
          updatedAt: nowIso,
        };
        updated.push(ws.attendance[idx]);
      } else {
        const rec: AttendanceRecord = {
          id: crypto.randomUUID(),
          ownerId,
          studentId: item.studentId,
          date,
          status: item.status,
          arrivalNote: item.arrivalNote,
          updatedAt: nowIso,
        };
        ws.attendance.push(rec);
        updated.push(rec);
      }
    }
    await saveLocalWorkspace(ownerId, ws);
    return updated;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const rows = entries.map((item) => ({
    owner_id: ownerId,
    student_id: item.studentId,
    date,
    status: item.status,
    arrival_note: item.arrivalNote,
    updated_at: nowIso,
  }));

  const { data, error } = await supabase
    .from('attendance_records')
    .upsert(rows, { onConflict: 'student_id,date' })
    .select('*');
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapAttendanceRow(r as Record<string, unknown>));
}

export async function upsertModule(
  ownerId: string,
  email: string,
  payload: Omit<LessonModule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'dailyPlans'> & {
    id?: string;
    dailyPlans?: Partial<DailyLessonPlan>[];
  },
  accessToken?: string
): Promise<{ module: LessonModule; moduleDailyStorageMode: 'supabase' | 'server_fallback' }> {
  const nowIso = new Date().toISOString();
  const dailyPlans = normalizeDailyPlans(payload.dailyPlans, payload);
  const firstFilled =
    dailyPlans.find((d) => d.activityTitle.trim() || d.coreApply.trim() || d.openingSteps.trim()) ??
    dailyPlans[0];

  const mergedPayload = {
    ...payload,
    materials: payload.materials?.trim() ? payload.materials : firstFilled?.materials || '',
    sparkQuestions: payload.sparkQuestions?.trim()
      ? payload.sparkQuestions
      : firstFilled?.sparkQuestions || '',
    openingSteps: payload.openingSteps?.trim()
      ? payload.openingSteps
      : firstFilled?.openingSteps || '',
    coreUnderstand: payload.coreUnderstand?.trim()
      ? payload.coreUnderstand
      : firstFilled?.coreUnderstand || '',
    coreApply: payload.coreApply?.trim() ? payload.coreApply : firstFilled?.coreApply || '',
    coreReflect: payload.coreReflect?.trim()
      ? payload.coreReflect
      : firstFilled?.coreReflect || '',
    closingSteps: payload.closingSteps?.trim()
      ? payload.closingSteps
      : firstFilled?.closingSteps || '',
    dailyPlans,
  };

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    if (mergedPayload.id) {
      const idx = ws.modules.findIndex((m) => m.id === mergedPayload.id);
      if (idx >= 0) {
        ws.modules[idx] = { ...ws.modules[idx], ...mergedPayload, updatedAt: nowIso };
        await saveLocalWorkspace(ownerId, ws);
        return { module: ws.modules[idx], moduleDailyStorageMode: 'supabase' };
      }
    }
    const created: LessonModule = {
      id: crypto.randomUUID(),
      ownerId,
      ...mergedPayload,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    ws.modules.unshift(created);
    await saveLocalWorkspace(ownerId, ws);
    return { module: created, moduleDailyStorageMode: 'supabase' };
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const baseRow = {
    owner_id: ownerId,
    title: mergedPayload.title,
    subtopic: mergedPayload.subtopic,
    age_group: mergedPayload.ageGroup,
    week_label: mergedPayload.weekLabel,
    date_range: mergedPayload.dateRange,
    dpl_dimensions: mergedPayload.dplDimensions,
    cp_elements: mergedPayload.cpElements,
    learning_objectives: mergedPayload.learningObjectives,
    pedagogy_model: mergedPayload.pedagogyModel,
    materials: mergedPayload.materials,
    spark_questions: mergedPayload.sparkQuestions,
    opening_steps: mergedPayload.openingSteps,
    core_understand: mergedPayload.coreUnderstand,
    core_apply: mergedPayload.coreApply,
    core_reflect: mergedPayload.coreReflect,
    closing_steps: mergedPayload.closingSteps,
    assessment_plan: mergedPayload.assessmentPlan,
    updated_at: nowIso,
  };

  const rowWithDaily = {
    ...baseRow,
    daily_plans: dailyPlans,
  };

  if (mergedPayload.id) {
    const { data, error } = await supabase
      .from('lesson_modules')
      .update(rowWithDaily)
      .eq('id', mergedPayload.id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (!error && data) {
      await deleteModuleDailyFallback(ownerId, mergedPayload.id);
      return {
        module: mapModuleRow(data as Record<string, unknown>),
        moduleDailyStorageMode: 'supabase',
      };
    }

    if (isMissingColumnError(error, 'daily_plans')) {
      const retry = await supabase
        .from('lesson_modules')
        .update(baseRow)
        .eq('id', mergedPayload.id)
        .eq('owner_id', ownerId)
        .select('*')
        .single();
      if (retry.error) throw new Error(retry.error.message);
      const mapped = mapModuleRow(retry.data as Record<string, unknown>);
      await saveModuleDailyFallback(ownerId, mapped.id, dailyPlans);
      return {
        module: { ...mapped, dailyPlans },
        moduleDailyStorageMode: 'server_fallback',
      };
    }

    throw new Error(error?.message || 'Gagal memperbarui modul ajar.');
  }

  const { data, error } = await supabase
    .from('lesson_modules')
    .insert(rowWithDaily)
    .select('*')
    .single();

  if (!error && data) {
    return {
      module: mapModuleRow(data as Record<string, unknown>),
      moduleDailyStorageMode: 'supabase',
    };
  }

  if (isMissingColumnError(error, 'daily_plans')) {
    const retry = await supabase.from('lesson_modules').insert(baseRow).select('*').single();
    if (retry.error) throw new Error(retry.error.message);
    const mapped = mapModuleRow(retry.data as Record<string, unknown>);
    await saveModuleDailyFallback(ownerId, mapped.id, dailyPlans);
    return {
      module: { ...mapped, dailyPlans },
      moduleDailyStorageMode: 'server_fallback',
    };
  }

  throw new Error(error?.message || 'Gagal menyimpan modul ajar.');
}

export async function deleteModuleById(
  ownerId: string,
  email: string,
  moduleId: string,
  accessToken?: string
): Promise<void> {
  await deleteModuleDailyFallback(ownerId, moduleId);
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    ws.modules = ws.modules.filter((m) => m.id !== moduleId);
    await saveLocalWorkspace(ownerId, ws);
    return;
  }
  const supabase = createSupabaseForRequest(accessToken)!;
  const { error } = await supabase
    .from('lesson_modules')
    .delete()
    .eq('id', moduleId)
    .eq('owner_id', ownerId);
  if (error) throw new Error(error.message);
}

export async function upsertAssessment(
  ownerId: string,
  email: string,
  payload: Omit<AssessmentEntry, 'id' | 'ownerId' | 'createdAt'> & { id?: string },
  accessToken?: string
): Promise<AssessmentEntry> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    if (payload.id) {
      const idx = ws.assessments.findIndex((a) => a.id === payload.id);
      if (idx >= 0) {
        ws.assessments[idx] = { ...ws.assessments[idx], ...payload };
        await saveLocalWorkspace(ownerId, ws);
        return ws.assessments[idx];
      }
    }
    const created: AssessmentEntry = {
      id: crypto.randomUUID(),
      ownerId,
      ...payload,
      createdAt: nowIso,
    };
    ws.assessments.unshift(created);
    await saveLocalWorkspace(ownerId, ws);
    return created;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const row = {
    owner_id: ownerId,
    student_id: payload.studentId,
    module_id: payload.moduleId || null,
    semester: payload.semester,
    observed_date: payload.observedDate,
    instrument_type: payload.instrumentType,
    cp_element: payload.cpElement,
    dpl_dimensions: payload.dplDimensions,
    title: payload.title,
    observation_notes: payload.observationNotes,
    child_quote: payload.childQuote,
    checklist_status: payload.checklistStatus,
    teacher_analysis: payload.teacherAnalysis,
    attachment_file_ids: payload.attachmentFileIds,
  };

  if (payload.id) {
    const { data, error } = await supabase
      .from('assessments')
      .update(row)
      .eq('id', payload.id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapAssessmentRow(data as Record<string, unknown>);
  }

  const { data, error } = await supabase.from('assessments').insert(row).select('*').single();
  if (error) throw new Error(error.message);
  return mapAssessmentRow(data as Record<string, unknown>);
}

export async function deleteAssessmentById(
  ownerId: string,
  email: string,
  assessmentId: string,
  accessToken?: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    ws.assessments = ws.assessments.filter((a) => a.id !== assessmentId);
    await saveLocalWorkspace(ownerId, ws);
    return;
  }
  const supabase = createSupabaseForRequest(accessToken)!;
  const { error } = await supabase
    .from('assessments')
    .delete()
    .eq('id', assessmentId)
    .eq('owner_id', ownerId);
  if (error) throw new Error(error.message);
}

export async function upsertSemesterReport(
  ownerId: string,
  email: string,
  payload: Omit<SemesterReport, 'id' | 'ownerId' | 'updatedAt'> & { id?: string },
  accessToken?: string
): Promise<SemesterReport> {
  const nowIso = new Date().toISOString();
  const ext = extractReportExtended(payload);

  const normalizedPhotos = {
    photoAgamaFileId: (ext.photoAgamaFileId as string | null) ?? null,
    photoJatiDiriFileId: (ext.photoJatiDiriFileId as string | null) ?? null,
    photoSteamFileId: (ext.photoSteamFileId as string | null) ?? null,
    photoP5FileId: (ext.photoP5FileId as string | null) ?? null,
    photoAgamaFileIds: (ext.photoAgamaFileIds as string[]) ?? [],
    photoJatiDiriFileIds: (ext.photoJatiDiriFileIds as string[]) ?? [],
    photoSteamFileIds: (ext.photoSteamFileIds as string[]) ?? [],
    photoP5FileIds: (ext.photoP5FileIds as string[]) ?? [],
    cpChecklistIds: (ext.cpChecklistIds as string[]) ?? [],
    cpChecklistLevels: (ext.cpChecklistLevels as Record<string, ChecklistDevelopmentLevel>) ?? {},
  };

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const idx = ws.reports.findIndex(
      (r) =>
        r.studentId === payload.studentId &&
        r.semester === payload.semester &&
        r.academicYear === payload.academicYear
    );
    if (idx >= 0) {
      ws.reports[idx] = {
        ...ws.reports[idx],
        ...payload,
        ...normalizedPhotos,
        updatedAt: nowIso,
      };
      await saveLocalWorkspace(ownerId, ws);
      return ws.reports[idx];
    }
    const created: SemesterReport = {
      id: crypto.randomUUID(),
      ownerId,
      ...payload,
      ...normalizedPhotos,
      updatedAt: nowIso,
    };
    ws.reports.push(created);
    await saveLocalWorkspace(ownerId, ws);
    return created;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const baseRow = {
    owner_id: ownerId,
    student_id: payload.studentId,
    semester: payload.semester,
    academic_year: payload.academicYear,
    narrative_agama: payload.narrativeAgama,
    narrative_jati_diri: payload.narrativeJatiDiri,
    narrative_literasi_steam: payload.narrativeLiterasiSteam,
    reflection_parents: payload.reflectionParents,
    status: payload.status,
    updated_at: nowIso,
  };
  const rowWithExt = { ...baseRow, extended_data: ext };

  const { data, error } = await supabase
    .from('semester_reports')
    .upsert(rowWithExt, { onConflict: 'student_id,semester,academic_year' })
    .select('*')
    .single();
  if (!error && data) {
    return mapReportRow(data as Record<string, unknown>, ext);
  }

  if (isMissingColumnError(error, 'extended_data')) {
    const retry = await supabase
      .from('semester_reports')
      .upsert(baseRow, { onConflict: 'student_id,semester,academic_year' })
      .select('*')
      .single();
    if (retry.error) throw new Error(retry.error.message);
    const rKey = `${payload.studentId}_${payload.semester}_${payload.academicYear}`;
    await saveExtendedReportFallback(ownerId, rKey, ext);
    return mapReportRow(retry.data as Record<string, unknown>, ext);
  }

  throw new Error(error?.message || 'Gagal menyimpan rapor semester.');
}

export async function insertMediaFile(
  ownerId: string,
  email: string,
  payload: Omit<MediaFileRecord, 'id' | 'ownerId' | 'createdAt'>,
  accessToken?: string
): Promise<MediaFileRecord> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const created: MediaFileRecord = {
      id: crypto.randomUUID(),
      ownerId,
      ...payload,
      createdAt: nowIso,
    };
    ws.files.unshift(created);
    await saveLocalWorkspace(ownerId, ws);
    return created;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const baseRow = {
    owner_id: ownerId,
    student_id: payload.studentId || null,
    module_id: payload.moduleId || null,
    assessment_id: payload.assessmentId || null,
    category: payload.category,
    file_name: payload.fileName,
    mime_type: payload.mimeType,
    file_size: payload.fileSize,
    storage_provider: payload.storageProvider,
    telegram_file_id: payload.telegramFileId,
    telegram_message_id: payload.telegramMessageId,
    local_path: payload.localPath,
    caption: payload.caption,
  };

  const extendedRow = {
    ...baseRow,
    telegram_channel_id: payload.telegramChannelId ?? null,
    telegram_channel_label: payload.telegramChannelLabel ?? null,
  };

  let { data, error } = await supabase.from('media_files').insert(extendedRow).select('*').single();
  if (
    error &&
    (error.message.includes('telegram_channel_id') ||
      error.message.includes('telegram_channel_label'))
  ) {
    const fallbackRes = await supabase.from('media_files').insert(baseRow).select('*').single();
    data = fallbackRes.data;
    error = fallbackRes.error;
  }
  if (error) throw new Error(error.message);
  return mapFileRow(data as Record<string, unknown>);
}

export async function syncMediaFilesFromChannel(
  ownerId: string,
  email: string,
  items: Array<{
    category: MediaFileRecord['category'];
    fileName: string;
    mimeType: string;
    fileSize: number;
    telegramFileId: string;
    telegramMessageId: number;
    telegramChannelId: string;
    telegramChannelLabel: string;
    caption: string;
    createdAt: string;
  }>,
  accessToken?: string
): Promise<{ imported: MediaFileRecord[]; skippedCount: number }> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const existingKeys = new Set(
      ws.files
        .filter((f) => f.telegramMessageId)
        .map((f) => `${f.telegramChannelId || ''}:${f.telegramMessageId}`)
    );

    const imported: MediaFileRecord[] = [];
    let skippedCount = 0;

    for (const item of items) {
      const key = `${item.telegramChannelId}:${item.telegramMessageId}`;
      const legacyKey = `:${item.telegramMessageId}`;
      if (existingKeys.has(key) || existingKeys.has(legacyKey)) {
        skippedCount++;
        continue;
      }
      const created: MediaFileRecord = {
        id: crypto.randomUUID(),
        ownerId,
        studentId: null,
        moduleId: null,
        assessmentId: null,
        category: item.category,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        storageProvider: 'telegram',
        telegramFileId: item.telegramFileId,
        telegramMessageId: item.telegramMessageId,
        telegramChannelId: item.telegramChannelId,
        telegramChannelLabel: item.telegramChannelLabel,
        localPath: null,
        caption: item.caption,
        createdAt: item.createdAt,
      };
      ws.files.unshift(created);
      existingKeys.add(key);
      imported.push(created);
    }

    if (imported.length > 0) {
      await saveLocalWorkspace(ownerId, ws);
    }
    return { imported, skippedCount };
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { data: existingRows, error: fetchErr } = await supabase
    .from('media_files')
    .select('telegram_file_id, telegram_message_id')
    .eq('owner_id', ownerId);
  if (fetchErr) throw new Error(fetchErr.message);

  const existingFileIds = new Set(
    (existingRows ?? [])
      .map((r) => (r as Record<string, unknown>).telegram_file_id)
      .filter(Boolean)
      .map(String)
  );
  const existingMsgIds = new Set(
    (existingRows ?? [])
      .map((r) => (r as Record<string, unknown>).telegram_message_id)
      .filter(Boolean)
      .map(Number)
  );

  const imported: MediaFileRecord[] = [];
  let skippedCount = 0;

  for (const item of items) {
    if (existingFileIds.has(item.telegramFileId) || existingMsgIds.has(item.telegramMessageId)) {
      skippedCount++;
      continue;
    }
    const created = await insertMediaFile(
      ownerId,
      email,
      {
        studentId: null,
        moduleId: null,
        assessmentId: null,
        category: item.category,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        storageProvider: 'telegram',
        telegramFileId: item.telegramFileId,
        telegramMessageId: item.telegramMessageId,
        telegramChannelId: item.telegramChannelId,
        telegramChannelLabel: item.telegramChannelLabel,
        localPath: null,
        caption: item.caption,
      },
      accessToken
    );
    existingFileIds.add(item.telegramFileId);
    imported.push(created);
  }

  return { imported, skippedCount };
}

export async function getMediaFileById(
  ownerId: string,
  email: string,
  fileId: string,
  accessToken?: string
): Promise<MediaFileRecord | null> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    return ws.files.find((f) => f.id === fileId) ?? null;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { data, error } = await supabase
    .from('media_files')
    .select('*')
    .eq('id', fileId)
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapFileRow(data as Record<string, unknown>) : null;
}

export async function deleteMediaFileById(
  ownerId: string,
  email: string,
  fileId: string,
  accessToken?: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    ws.files = ws.files.filter((f) => f.id !== fileId);
    ws.assessments = ws.assessments.map((a) => ({
      ...a,
      attachmentFileIds: a.attachmentFileIds.filter((id) => id !== fileId),
    }));
    await saveLocalWorkspace(ownerId, ws);
    return;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { error } = await supabase
    .from('media_files')
    .delete()
    .eq('id', fileId)
    .eq('owner_id', ownerId);
  if (error) throw new Error(error.message);
}

export function isEligibleLocalUploadForTelegram(file: MediaFileRecord): boolean {
  return (
    file.storageProvider === 'preview_local' &&
    Boolean(file.localPath && !file.localPath.startsWith('sample:'))
  );
}

export async function listPendingLocalMediaFiles(
  ownerId: string,
  email: string,
  accessToken?: string
): Promise<MediaFileRecord[]> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    return ws.files.filter(isEligibleLocalUploadForTelegram);
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { data, error } = await supabase
    .from('media_files')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('storage_provider', 'preview_local')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => mapFileRow(r as Record<string, unknown>))
    .filter(isEligibleLocalUploadForTelegram);
}

export async function markMediaFileUploadedToTelegram(
  ownerId: string,
  email: string,
  params: {
    fileId: string;
    telegramFileId: string;
    telegramMessageId: number;
    telegramChannelId: string;
    telegramChannelLabel: string;
  },
  accessToken?: string
): Promise<MediaFileRecord | null> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const idx = ws.files.findIndex((f) => f.id === params.fileId);
    if (idx < 0) return null;
    const updated: MediaFileRecord = {
      ...ws.files[idx],
      storageProvider: 'telegram',
      telegramFileId: params.telegramFileId,
      telegramMessageId: params.telegramMessageId,
      telegramChannelId: params.telegramChannelId,
      telegramChannelLabel: params.telegramChannelLabel,
      localPath: null,
    };
    ws.files[idx] = updated;
    await saveLocalWorkspace(ownerId, ws);
    return updated;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const baseUpdate = {
    storage_provider: 'telegram',
    telegram_file_id: params.telegramFileId,
    telegram_message_id: params.telegramMessageId,
    local_path: null,
  };
  const extendedUpdate = {
    ...baseUpdate,
    telegram_channel_id: params.telegramChannelId,
    telegram_channel_label: params.telegramChannelLabel,
  };

  let { data, error } = await supabase
    .from('media_files')
    .update(extendedUpdate)
    .eq('id', params.fileId)
    .eq('owner_id', ownerId)
    .select('*')
    .maybeSingle();

  if (
    error &&
    (error.message.includes('telegram_channel_id') ||
      error.message.includes('telegram_channel_label'))
  ) {
    const fallbackRes = await supabase
      .from('media_files')
      .update(baseUpdate)
      .eq('id', params.fileId)
      .eq('owner_id', ownerId)
      .select('*')
      .maybeSingle();
    data = fallbackRes.data;
    error = fallbackRes.error;
  }
  if (error) throw new Error(error.message);
  if (!data) return null;
  const mapped = mapFileRow(data as Record<string, unknown>);
  return {
    ...mapped,
    telegramChannelId: mapped.telegramChannelId || params.telegramChannelId,
    telegramChannelLabel: mapped.telegramChannelLabel || params.telegramChannelLabel,
  };
}

// ---------- Jurnal Sholat & Doa Harian ----------

export async function upsertWorshipItem(
  ownerId: string,
  email: string,
  payload: {
    id?: string;
    category: WorshipCategory;
    title: string;
    targetNote: string;
    sortOrder?: number;
    isActive?: boolean;
  },
  accessToken?: string
): Promise<{ item: WorshipItem; worshipStorageMode: 'supabase' | 'server_fallback' }> {
  const nowIso = new Date().toISOString();

  const applyToBucket = (items: WorshipItem[]): { nextItems: WorshipItem[]; saved: WorshipItem } => {
    if (payload.id) {
      const idx = items.findIndex((i) => i.id === payload.id);
      if (idx >= 0) {
        const updated: WorshipItem = {
          ...items[idx],
          category: payload.category,
          title: payload.title,
          targetNote: payload.targetNote,
          sortOrder: payload.sortOrder ?? items[idx].sortOrder,
          isActive: payload.isActive ?? items[idx].isActive,
        };
        const nextItems = items.map((it, i) => (i === idx ? updated : it));
        return { nextItems, saved: updated };
      }
    }
    const maxOrder = items.reduce((m, it) => Math.max(m, it.sortOrder || 0), 0);
    const created: WorshipItem = {
      id: crypto.randomUUID(),
      ownerId,
      category: payload.category,
      title: payload.title,
      targetNote: payload.targetNote,
      sortOrder: payload.sortOrder ?? maxOrder + 1,
      isActive: payload.isActive ?? true,
      createdAt: nowIso,
    };
    return { nextItems: [...items, created], saved: created };
  };

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const { nextItems, saved } = applyToBucket(ws.worshipItems ?? []);
    ws.worshipItems = nextItems;
    await saveLocalWorkspace(ownerId, ws);
    return { item: saved, worshipStorageMode: 'server_fallback' };
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  if (payload.id) {
    const { data, error } = await supabase
      .from('worship_items')
      .update({
        category: payload.category,
        title: payload.title,
        target_note: payload.targetNote,
        ...(payload.sortOrder !== undefined ? { sort_order: payload.sortOrder } : {}),
        ...(payload.isActive !== undefined ? { is_active: payload.isActive } : {}),
      })
      .eq('id', payload.id)
      .eq('owner_id', ownerId)
      .select('*')
      .single();

    if (isMissingTableError(error)) {
      const fb = await getOrInitWorshipFallback(ownerId);
      const { nextItems, saved } = applyToBucket(fb.items);
      await saveWorshipFallback(ownerId, { ...fb, items: nextItems });
      return { item: saved, worshipStorageMode: 'server_fallback' };
    }
    if (error) throw new Error(error.message);
    return { item: mapWorshipItemRow(data as Record<string, unknown>), worshipStorageMode: 'supabase' };
  }

  const { data: existingOrder } = await supabase
    .from('worship_items')
    .select('sort_order')
    .eq('owner_id', ownerId)
    .order('sort_order', { ascending: false })
    .limit(1);

  const nextOrder =
    payload.sortOrder ??
    ((existingOrder?.[0] as { sort_order?: number } | undefined)?.sort_order ?? 0) + 1;

  const { data, error } = await supabase
    .from('worship_items')
    .insert({
      owner_id: ownerId,
      category: payload.category,
      title: payload.title,
      target_note: payload.targetNote,
      sort_order: nextOrder,
      is_active: payload.isActive ?? true,
    })
    .select('*')
    .single();

  if (isMissingTableError(error)) {
    const fb = await getOrInitWorshipFallback(ownerId);
    const { nextItems, saved } = applyToBucket(fb.items);
    await saveWorshipFallback(ownerId, { ...fb, items: nextItems });
    return { item: saved, worshipStorageMode: 'server_fallback' };
  }
  if (error) throw new Error(error.message);
  return { item: mapWorshipItemRow(data as Record<string, unknown>), worshipStorageMode: 'supabase' };
}

export async function deleteWorshipItemById(
  ownerId: string,
  email: string,
  itemId: string,
  accessToken?: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    ws.worshipItems = (ws.worshipItems ?? []).filter((i) => i.id !== itemId);
    ws.worshipRecords = (ws.worshipRecords ?? []).filter((r) => r.worshipItemId !== itemId);
    await saveLocalWorkspace(ownerId, ws);
    return;
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const { error } = await supabase
    .from('worship_items')
    .delete()
    .eq('id', itemId)
    .eq('owner_id', ownerId);

  if (isMissingTableError(error)) {
    const fb = await getOrInitWorshipFallback(ownerId);
    await saveWorshipFallback(ownerId, {
      items: fb.items.filter((i) => i.id !== itemId),
      records: fb.records.filter((r) => r.worshipItemId !== itemId),
    });
    return;
  }
  if (error) throw new Error(error.message);
}

export async function saveWorshipRecordsBatch(
  ownerId: string,
  email: string,
  payload: {
    recordedDate: string;
    worshipItemId: string;
    semester: string;
    entries: Array<{
      studentId: string;
      achievement: WorshipAchievement | null;
      teacherNote: string;
    }>;
  },
  accessToken?: string
): Promise<{
  savedRecords: WorshipRecord[];
  removedStudentIds: string[];
  worshipStorageMode: 'supabase' | 'server_fallback';
}> {
  const nowIso = new Date().toISOString();
  const { recordedDate, worshipItemId, semester, entries } = payload;

  const applyToRecords = (existing: WorshipRecord[]) => {
    const entryMap = new Map(entries.map((e) => [e.studentId, e]));
    const remaining = existing.filter(
      (r) =>
        !(
          r.worshipItemId === worshipItemId &&
          r.recordedDate === recordedDate &&
          entryMap.has(r.studentId)
        )
    );
    const savedRecords: WorshipRecord[] = [];
    const removedStudentIds: string[] = [];

    for (const entry of entries) {
      if (!entry.achievement) {
        removedStudentIds.push(entry.studentId);
        continue;
      }
      const prev = existing.find(
        (r) =>
          r.studentId === entry.studentId &&
          r.worshipItemId === worshipItemId &&
          r.recordedDate === recordedDate
      );
      const rec: WorshipRecord = {
        id: prev?.id || crypto.randomUUID(),
        ownerId,
        studentId: entry.studentId,
        worshipItemId,
        recordedDate,
        semester,
        achievement: entry.achievement,
        teacherNote: entry.teacherNote || '',
        updatedAt: nowIso,
      };
      remaining.push(rec);
      savedRecords.push(rec);
    }

    return { nextRecords: remaining, savedRecords, removedStudentIds };
  };

  if (!isSupabaseConfigured()) {
    const ws = await getOrInitLocalWorkspace(ownerId, email);
    const { nextRecords, savedRecords, removedStudentIds } = applyToRecords(ws.worshipRecords ?? []);
    ws.worshipRecords = nextRecords;
    await saveLocalWorkspace(ownerId, ws);
    return { savedRecords, removedStudentIds, worshipStorageMode: 'server_fallback' };
  }

  const supabase = createSupabaseForRequest(accessToken)!;
  const toDeleteIds = entries.filter((e) => !e.achievement).map((e) => e.studentId);
  const toUpsert = entries.filter(
    (e): e is { studentId: string; achievement: WorshipAchievement; teacherNote: string } =>
      Boolean(e.achievement)
  );

  if (toDeleteIds.length > 0) {
    const { error: delErr } = await supabase
      .from('worship_records')
      .delete()
      .eq('owner_id', ownerId)
      .eq('worship_item_id', worshipItemId)
      .eq('recorded_date', recordedDate)
      .in('student_id', toDeleteIds);

    if (isMissingTableError(delErr)) {
      const fb = await getOrInitWorshipFallback(ownerId);
      const { nextRecords, savedRecords, removedStudentIds } = applyToRecords(fb.records);
      await saveWorshipFallback(ownerId, { ...fb, records: nextRecords });
      return { savedRecords, removedStudentIds, worshipStorageMode: 'server_fallback' };
    }
    if (delErr) throw new Error(delErr.message);
  }

  let savedRecords: WorshipRecord[] = [];
  if (toUpsert.length > 0) {
    const rows = toUpsert.map((item) => ({
      owner_id: ownerId,
      student_id: item.studentId,
      worship_item_id: worshipItemId,
      recorded_date: recordedDate,
      semester,
      achievement: item.achievement,
      teacher_note: item.teacherNote || '',
      updated_at: nowIso,
    }));

    const { data, error } = await supabase
      .from('worship_records')
      .upsert(rows, { onConflict: 'student_id,worship_item_id,recorded_date' })
      .select('*');

    if (isMissingTableError(error)) {
      const fb = await getOrInitWorshipFallback(ownerId);
      const { nextRecords, savedRecords: fbSaved, removedStudentIds } = applyToRecords(fb.records);
      await saveWorshipFallback(ownerId, { ...fb, records: nextRecords });
      return { savedRecords: fbSaved, removedStudentIds, worshipStorageMode: 'server_fallback' };
    }
    if (error) throw new Error(error.message);
    savedRecords = (data ?? []).map((r) => mapWorshipRecordRow(r as Record<string, unknown>));
  }

  return {
    savedRecords,
    removedStudentIds: toDeleteIds,
    worshipStorageMode: 'supabase',
  };
}

// ---------- Telegram Cloud Session & Channels Backup (Supabase) ----------

export interface TelegramCloudBackupPayload {
  apiId?: string;
  apiHash?: string;
  stringSession?: string;
  accountLabel?: string;
  autoConnectOnBoot?: boolean;
  channels: TelegramChannelConfig[];
  updatedAt?: string;
}

export type TelegramBackupStatus = NonNullable<
  ConnectionSettingsPublicView['telegram']['backupStatus']
>;

function deriveTelegramSecretKey(ownerId: string): Buffer {
  const customSecret = process.env.SESSION_ENCRYPTION_SECRET?.trim();
  const sbUrl = getSupabaseUrl() || '';
  const sbAnon = getSupabaseAnonKey() || '';
  const material = customSecret
    ? `${customSecret}|${ownerId}`
    : `${sbUrl}|${sbAnon}|paud-telegram-backup-v1|${ownerId}`;
  return crypto.createHash('sha256').update(material, 'utf-8').digest();
}

function encryptTelegramSecret(ownerId: string, plainText?: string): string | undefined {
  const trimmed = plainText?.trim() || '';
  if (!trimmed) return undefined;
  const key = deriveTelegramSecretKey(ownerId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(ownerId, 'utf-8'));
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptTelegramSecret(ownerId: string, encoded?: unknown): string | undefined {
  if (typeof encoded !== 'string' || !encoded.trim()) return undefined;
  const parts = encoded.trim().split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return undefined;
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const payload = Buffer.from(parts[3], 'base64');
    const key = deriveTelegramSecretKey(ownerId);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(ownerId, 'utf-8'));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(payload), decipher.final()]).toString('utf-8');
    return plain.trim() || undefined;
  } catch {
    return undefined;
  }
}

function sanitizeBackupChannels(raw: unknown): TelegramChannelConfig[] {
  if (!Array.isArray(raw)) return [];
  const sanitized: TelegramChannelConfig[] = raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).chatId === 'string')
    )
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim()
          : `Channel Privat ${idx + 1}`,
      chatId: String(item.chatId).trim(),
      ...(typeof item.accessHash === 'string' && item.accessHash.trim()
        ? { accessHash: item.accessHash.trim() }
        : {}),
      categories: Array.isArray(item.categories)
        ? (item.categories.filter((c): c is TelegramChannelConfig['categories'][number] => typeof c === 'string'))
        : [],
      isDefault: Boolean(item.isDefault),
    }))
    .filter((ch) => Boolean(ch.chatId));

  if (sanitized.length > 0 && !sanitized.some((ch) => ch.isDefault)) {
    sanitized[0].isDefault = true;
  }
  return sanitized;
}

async function ensureTeacherProfileRowForBackup(
  supabase: SupabaseClient,
  ownerId: string,
  email: string
): Promise<{ id: string; extendedData: Record<string, unknown> }> {
  const { data: existing, error: selectErr } = await supabase
    .from('teacher_profiles')
    .select('id, extended_data')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (isMissingColumnError(selectErr, 'extended_data')) {
    throw new Error('MISSING_EXTENDED_DATA_COLUMN');
  }
  if (selectErr) throw new Error(selectErr.message);

  if (existing) {
    return {
      id: String(existing.id),
      extendedData: asExtObj((existing as Record<string, unknown>).extended_data),
    };
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('teacher_profiles')
    .insert({
      owner_id: ownerId,
      email,
      teacher_name: email ? email.split('@')[0] : 'Guru PAUD',
      school_name: 'Satuan PAUD',
      class_group: 'Kelompok B (5-6 Tahun)',
      active_semester: 'Semester 1 (Ganjil)',
      academic_year: '2026/2027',
      extended_data: {},
    })
    .select('id, extended_data')
    .single();

  if (isMissingColumnError(insertErr, 'extended_data')) {
    throw new Error('MISSING_EXTENDED_DATA_COLUMN');
  }
  if (insertErr || !inserted) {
    throw new Error(insertErr?.message || 'Gagal menyiapkan baris profil guru.');
  }

  return {
    id: String(inserted.id),
    extendedData: asExtObj((inserted as Record<string, unknown>).extended_data),
  };
}

export async function getTelegramCloudBackup(
  ownerId: string,
  accessToken?: string
): Promise<{ backup: TelegramCloudBackupPayload | null; status: TelegramBackupStatus }> {
  if (!isSupabaseConfigured()) {
    return {
      backup: null,
      status: {
        enabled: false,
        hasCloudSession: false,
        cloudChannelsCount: 0,
        storageMode: 'local_only',
        message: 'Mode preview lokal aktif. Hubungkan Supabase agar sesi Telegram ikut tersimpan ke akun Anda.',
      },
    };
  }

  const supabase = createSupabaseForRequest(accessToken);
  if (!supabase) {
    return {
      backup: null,
      status: {
        enabled: false,
        hasCloudSession: false,
        cloudChannelsCount: 0,
        storageMode: 'local_only',
      },
    };
  }

  const { data: row, error } = await supabase
    .from('teacher_profiles')
    .select('id, extended_data')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (isMissingColumnError(error, 'extended_data')) {
    return {
      backup: null,
      status: {
        enabled: true,
        hasCloudSession: false,
        cloudChannelsCount: 0,
        storageMode: 'missing_column',
        message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
      },
    };
  }

  if (error) {
    throw new Error(error.message);
  }

  const ext = asExtObj((row as Record<string, unknown> | null)?.extended_data);
  const rawBackup = asExtObj(ext.telegramBackup);
  if (Object.keys(rawBackup).length === 0) {
    return {
      backup: null,
      status: {
        enabled: true,
        hasCloudSession: false,
        cloudChannelsCount: 0,
        storageMode: 'supabase',
        message: 'Belum ada cadangan sesi Telegram di akun Supabase.',
      },
    };
  }

  const apiId = typeof rawBackup.apiId === 'string' ? rawBackup.apiId.trim() : '';
  const apiHash = decryptTelegramSecret(ownerId, rawBackup.apiHashEnc);
  const stringSession = decryptTelegramSecret(ownerId, rawBackup.stringSessionEnc);
  const accountLabel =
    typeof rawBackup.accountLabel === 'string' ? rawBackup.accountLabel.trim() : '';
  const autoConnectOnBoot = rawBackup.autoConnectOnBoot !== false;
  const channels = sanitizeBackupChannels(rawBackup.channels);
  const updatedAt = typeof rawBackup.updatedAt === 'string' ? rawBackup.updatedAt : undefined;

  const hasCloudSession = Boolean(apiId && apiHash && stringSession);
  return {
    backup: {
      ...(apiId ? { apiId } : {}),
      ...(apiHash ? { apiHash } : {}),
      ...(stringSession ? { stringSession } : {}),
      ...(accountLabel ? { accountLabel } : {}),
      autoConnectOnBoot,
      channels,
      updatedAt,
    },
    status: {
      enabled: true,
      hasCloudSession,
      cloudChannelsCount: channels.length,
      storageMode: 'supabase',
      updatedAt,
      message: hasCloudSession
        ? 'Sesi dan daftar channel Telegram tersimpan aman di akun Supabase.'
        : channels.length > 0
          ? 'Daftar channel tersimpan di akun Supabase (belum ada sesi aktif).'
          : 'Belum ada cadangan sesi Telegram di akun Supabase.',
    },
  };
}

export async function saveTelegramCloudBackup(
  ownerId: string,
  email: string,
  input: {
    apiId?: string;
    apiHash?: string;
    stringSession?: string;
    accountLabel?: string;
    autoConnectOnBoot?: boolean;
    channels?: TelegramChannelConfig[];
  },
  accessToken?: string
): Promise<TelegramBackupStatus> {
  if (!isSupabaseConfigured()) {
    return {
      enabled: false,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'local_only',
      message: 'Mode preview lokal aktif. Cadangan cloud Supabase nonaktif.',
    };
  }

  const supabase = createSupabaseForRequest(accessToken);
  if (!supabase) {
    return {
      enabled: false,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'local_only',
    };
  }

  try {
    const { extendedData } = await ensureTeacherProfileRowForBackup(supabase, ownerId, email);
    const channels = sanitizeBackupChannels(input.channels);
    const nowIso = new Date().toISOString();
    const apiId = input.apiId?.trim() || '';
    const apiHashEnc = encryptTelegramSecret(ownerId, input.apiHash);
    const stringSessionEnc = encryptTelegramSecret(ownerId, input.stringSession);
    const accountLabel = stringSessionEnc ? input.accountLabel?.trim() || '' : '';

    const nextBackup = {
      apiId,
      ...(apiHashEnc ? { apiHashEnc } : {}),
      ...(stringSessionEnc ? { stringSessionEnc } : {}),
      accountLabel,
      autoConnectOnBoot:
        input.autoConnectOnBoot !== undefined
          ? input.autoConnectOnBoot && Boolean(stringSessionEnc)
          : Boolean(stringSessionEnc),
      channels,
      updatedAt: nowIso,
    };

    const nextExt = {
      ...extendedData,
      telegramBackup: nextBackup,
    };

    const { error: updateErr } = await supabase
      .from('teacher_profiles')
      .update({
        extended_data: nextExt,
        updated_at: nowIso,
      })
      .eq('owner_id', ownerId);

    if (isMissingColumnError(updateErr, 'extended_data')) {
      return {
        enabled: true,
        hasCloudSession: false,
        cloudChannelsCount: 0,
        storageMode: 'missing_column',
        message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
      };
    }

    if (updateErr) throw new Error(updateErr.message);

    const hasCloudSession = Boolean(apiId && apiHashEnc && stringSessionEnc);
    return {
      enabled: true,
      hasCloudSession,
      cloudChannelsCount: channels.length,
      storageMode: 'supabase',
      updatedAt: nowIso,
      message: hasCloudSession
        ? 'Sesi dan daftar channel Telegram tersimpan otomatis ke akun Supabase.'
        : 'Pengaturan Telegram tersimpan ke akun Supabase.',
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'MISSING_EXTENDED_DATA_COLUMN') {
      return {
        enabled: true,
        hasCloudSession: false,
        cloudChannelsCount: 0,
        storageMode: 'missing_column',
        message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
      };
    }
    throw err;
  }
}

export async function clearTelegramCloudSessionBackup(
  ownerId: string,
  accessToken?: string
): Promise<TelegramBackupStatus> {
  if (!isSupabaseConfigured()) {
    return {
      enabled: false,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'local_only',
    };
  }

  const supabase = createSupabaseForRequest(accessToken);
  if (!supabase) {
    return {
      enabled: false,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'local_only',
    };
  }

  const { data: existing, error: selectErr } = await supabase
    .from('teacher_profiles')
    .select('id, extended_data')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (isMissingColumnError(selectErr, 'extended_data')) {
    return {
      enabled: true,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'missing_column',
      message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
    };
  }
  if (selectErr) throw new Error(selectErr.message);
  if (!existing) {
    return {
      enabled: true,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'supabase',
      message: 'Sesi Telegram di server maupun Supabase sudah bersih.',
    };
  }

  const ext = asExtObj((existing as Record<string, unknown>).extended_data);
  const prevBackup = asExtObj(ext.telegramBackup);
  const channels = sanitizeBackupChannels(prevBackup.channels);
  const nowIso = new Date().toISOString();

  const nextBackup = {
    ...(typeof prevBackup.apiId === 'string' && prevBackup.apiId ? { apiId: prevBackup.apiId } : {}),
    ...(typeof prevBackup.apiHashEnc === 'string' && prevBackup.apiHashEnc
      ? { apiHashEnc: prevBackup.apiHashEnc }
      : {}),
    accountLabel: '',
    channels,
    updatedAt: nowIso,
  };

  const { error: updateErr } = await supabase
    .from('teacher_profiles')
    .update({
      extended_data: {
        ...ext,
        telegramBackup: nextBackup,
      },
      updated_at: nowIso,
    })
    .eq('owner_id', ownerId);

  if (isMissingColumnError(updateErr, 'extended_data')) {
    return {
      enabled: true,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'missing_column',
    };
  }
  if (updateErr) throw new Error(updateErr.message);

  return {
    enabled: true,
    hasCloudSession: false,
    cloudChannelsCount: channels.length,
    storageMode: 'supabase',
    updatedAt: nowIso,
    message: 'Sesi Telegram telah dihapus dari server maupun cadangan Supabase.',
  };
}

// ---------- AI Multi-Provider Cloud Backup & Boot Auto-Restore (Supabase) ----------

function decodeAiBackupObject(ownerId: string, rawAi: Record<string, unknown>): StoredAiConfig | null {
  if (Object.keys(rawAi).length === 0) return null;
  const rawEntries = Array.isArray(rawAi.entries) ? rawAi.entries : [];
  const entries: StoredAiEntry[] = rawEntries
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const providerRaw = typeof item.provider === 'string' ? item.provider.trim() : 'gemini';
      const provider: AiProviderType =
        providerRaw === 'groq' ||
        providerRaw === 'openai' ||
        providerRaw === 'openai_compatible'
          ? providerRaw
          : 'gemini';
      const apiKey = decryptTelegramSecret(ownerId, item.apiKeyEnc);
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim()
            : `Kunci AI ${idx + 1}`,
        provider,
        model:
          typeof item.model === 'string' && item.model.trim()
            ? item.model.trim()
            : 'gemini-4-hydrogen',
        ...(typeof item.baseUrl === 'string' && item.baseUrl.trim()
          ? { baseUrl: item.baseUrl.trim() }
          : {}),
        ...(apiKey ? { apiKey } : {}),
        enabled: item.enabled !== false,
      };
    });

  if (entries.length === 0) return null;

  return {
    failoverMode: (rawAi.failoverMode === 'primary_only' ? 'primary_only' : 'auto') as AiFailoverMode,
    useServerGeminiFallback: rawAi.useServerGeminiFallback !== false,
    entries,
  };
}

export async function getAiCloudBackup(
  ownerId: string,
  accessToken?: string
): Promise<{ backup: StoredAiConfig | null; status: AiBackupStatus }> {
  if (!isSupabaseConfigured()) {
    return {
      backup: null,
      status: {
        enabled: false,
        cloudEntriesCount: 0,
        storageMode: 'local_only',
        message: 'Mode preview lokal aktif. Pengaturan AI disimpan di server lokal.',
      },
    };
  }

  const supabase = createSupabaseForRequest(accessToken);
  if (!supabase) {
    return {
      backup: null,
      status: {
        enabled: false,
        cloudEntriesCount: 0,
        storageMode: 'local_only',
      },
    };
  }

  const { data: row, error } = await supabase
    .from('teacher_profiles')
    .select('id, extended_data')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (isMissingColumnError(error, 'extended_data')) {
    return {
      backup: null,
      status: {
        enabled: true,
        cloudEntriesCount: 0,
        storageMode: 'missing_column',
        message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
      },
    };
  }
  if (error) throw new Error(error.message);

  const ext = asExtObj((row as Record<string, unknown> | null)?.extended_data);
  const rawAi = asExtObj(ext.aiConfigBackup);
  const decoded = decodeAiBackupObject(ownerId, rawAi);
  const updatedAt = typeof rawAi.updatedAt === 'string' ? rawAi.updatedAt : undefined;

  if (!decoded) {
    return {
      backup: null,
      status: {
        enabled: true,
        cloudEntriesCount: 0,
        storageMode: 'supabase',
        message: 'Belum ada cadangan kunci API AI di akun Supabase.',
      },
    };
  }

  return {
    backup: decoded,
    status: {
      enabled: true,
      cloudEntriesCount: decoded.entries.length,
      storageMode: 'supabase',
      updatedAt,
      message: `${decoded.entries.length} kunci AI tersimpan aman & terenkripsi di akun Supabase Anda.`,
    },
  };
}

export async function saveAiCloudBackup(
  ownerId: string,
  email: string,
  aiConfig: StoredAiConfig,
  accessToken?: string
): Promise<AiBackupStatus> {
  if (!isSupabaseConfigured()) {
    return {
      enabled: false,
      cloudEntriesCount: 0,
      storageMode: 'local_only',
      message: 'Mode preview lokal aktif. Pengaturan AI tersimpan di server lokal.',
    };
  }

  const supabase = createSupabaseForRequest(accessToken);
  if (!supabase) {
    return {
      enabled: false,
      cloudEntriesCount: 0,
      storageMode: 'local_only',
    };
  }

  try {
    const { extendedData } = await ensureTeacherProfileRowForBackup(supabase, ownerId, email);
    const nowIso = new Date().toISOString();

    const encryptedEntries = aiConfig.entries.map((entry) => {
      const apiKeyEnc = encryptTelegramSecret(ownerId, entry.apiKey);
      return {
        id: entry.id,
        label: entry.label,
        provider: entry.provider,
        model: entry.model,
        ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
        ...(apiKeyEnc ? { apiKeyEnc } : {}),
        enabled: entry.enabled,
      };
    });

    const nextAiBackup = {
      failoverMode: aiConfig.failoverMode,
      useServerGeminiFallback: aiConfig.useServerGeminiFallback,
      entries: encryptedEntries,
      updatedAt: nowIso,
    };

    const { error: updateErr } = await supabase
      .from('teacher_profiles')
      .update({
        extended_data: {
          ...extendedData,
          aiConfigBackup: nextAiBackup,
        },
        updated_at: nowIso,
      })
      .eq('owner_id', ownerId);

    if (isMissingColumnError(updateErr, 'extended_data')) {
      return {
        enabled: true,
        cloudEntriesCount: 0,
        storageMode: 'missing_column',
        message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
      };
    }
    if (updateErr) throw new Error(updateErr.message);

    return {
      enabled: true,
      cloudEntriesCount: encryptedEntries.length,
      storageMode: 'supabase',
      updatedAt: nowIso,
      message:
        encryptedEntries.length > 0
          ? `${encryptedEntries.length} kunci API AI tersimpan otomatis & terenkripsi ke Supabase.`
          : 'Daftar kunci AI pada cadangan Supabase diperbarui.',
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'MISSING_EXTENDED_DATA_COLUMN') {
      return {
        enabled: true,
        cloudEntriesCount: 0,
        storageMode: 'missing_column',
        message: 'Kolom extended_data pada tabel teacher_profiles belum ada di database Supabase Anda.',
      };
    }
    throw err;
  }
}

export async function restoreLatestCloudConfigsOnBoot(): Promise<{
  telegramRestored: boolean;
  aiRestored: boolean;
}> {
  if (!isSupabaseConfigured() || !getSupabaseServiceKey()) {
    return { telegramRestored: false, aiRestored: false };
  }

  const supabase = createSupabaseForRequest();
  if (!supabase) {
    return { telegramRestored: false, aiRestored: false };
  }

  try {
    const { data: rows, error } = await supabase
      .from('teacher_profiles')
      .select('owner_id, extended_data, updated_at')
      .order('updated_at', { ascending: false })
      .limit(10);

    if (error || !Array.isArray(rows) || rows.length === 0) {
      return { telegramRestored: false, aiRestored: false };
    }

    let telegramRestored = false;
    let aiRestored = false;

    for (const rawRow of rows) {
      const row = rawRow as Record<string, unknown>;
      const ownerId = typeof row.owner_id === 'string' ? row.owner_id : '';
      if (!ownerId) continue;
      const ext = asExtObj(row.extended_data);

      if (!telegramRestored) {
        const rawTg = asExtObj(ext.telegramBackup);
        const apiId = typeof rawTg.apiId === 'string' ? rawTg.apiId.trim() : '';
        const apiHash = decryptTelegramSecret(ownerId, rawTg.apiHashEnc);
        const stringSession = decryptTelegramSecret(ownerId, rawTg.stringSessionEnc);
        const accountLabel =
          typeof rawTg.accountLabel === 'string' ? rawTg.accountLabel.trim() : '';
        const autoConnectOnBoot = rawTg.autoConnectOnBoot !== false;
        const channels = sanitizeBackupChannels(rawTg.channels);

        if (autoConnectOnBoot && apiId && apiHash && stringSession) {
          telegramRestored = await restoreTelegramConfigFromBackup({
            apiId,
            apiHash,
            stringSession,
            accountLabel,
            autoConnectOnBoot,
            channels,
          });
        }
      }

      if (!aiRestored) {
        const rawAi = asExtObj(ext.aiConfigBackup);
        const decodedAi = decodeAiBackupObject(ownerId, rawAi);
        if (decodedAi) {
          aiRestored = await restoreAiConfigFromBackup(decodedAi);
        }
      }

      if (telegramRestored && aiRestored) break;
    }

    return { telegramRestored, aiRestored };
  } catch (err) {
    console.warn('Boot cloud config restore skipped:', err instanceof Error ? err.message : err);
    return { telegramRestored: false, aiRestored: false };
  }
}
