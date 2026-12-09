export const CP_ELEMENTS = [
  'Nilai Agama dan Budi Pekerti',
  'Jati Diri',
  'Dasar-dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni',
] as const;

export type CpElement = (typeof CP_ELEMENTS)[number];

export const DPL_DIMENSIONS = [
  'Keimanan dan Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
] as const;

export type DplDimension = (typeof DPL_DIMENSIONS)[number];

export const DEEP_LEARNING_PRINCIPLES = [
  'Berkesadaran (Mindful)',
  'Bermakna (Meaningful)',
  'Menggembirakan (Joyful)',
] as const;

export type InstrumentType = 'anekdot' | 'ceklis' | 'hasil_karya' | 'foto_berseri';
export type AttendanceStatus = 'hadir' | 'izin' | 'sakit' | 'alpha';
export type WorshipCategory = 'sholat' | 'doa' | 'hafalan';
export type WorshipAchievement = 'BB' | 'MB' | 'BSH' | 'BSB';
export type ChecklistDevelopmentLevel = 'BB' | 'MB' | 'BSH' | 'BSB';
export type FileCategory =
  | 'hasil_karya'
  | 'foto_berseri'
  | 'foto_anak'
  | 'ekspor_modul'
  | 'ekspor_rapor'
  | 'dokumen_pembelajaran';

export interface TeacherProfile {
  id: string;
  ownerId: string;
  email: string;
  teacherName: string;
  schoolName: string;
  npsn: string;
  headmasterName: string;
  classGroup: string;
  activeSemester: string;
  academicYear: string;
  schoolAddress?: string;
  schoolAddressLine2?: string;
  reportPlace?: string;
  teacherNip?: string;
  headmasterNip?: string;
  headmasterNip2?: string;
  logoFileId?: string | null;
  letterheadFileId?: string | null;
  updatedAt: string;
}

export interface Student {
  id: string;
  ownerId: string;
  fullName: string;
  nickname: string;
  gender: 'L' | 'P';
  birthDate: string;
  ageGroup: string;
  parentName: string;
  specialNotes: string;
  photoFileId: string | null;
  nik?: string;
  nipd?: string;
  birthPlace?: string;
  religion?: string;
  childOrder?: string;
  totalSiblings?: string;
  fatherName?: string;
  motherName?: string;
  parentPhone?: string;
  fatherJob?: string;
  motherJob?: string;
  parentAddress?: string;
  parentDistrict?: string;
  parentCity?: string;
  parentProvince?: string;
  parentPostalCode?: string;
  citizenship?: string;
  siblingsBiological?: string;
  siblingsStep?: string;
  siblingsAdopted?: string;
  homeLanguage?: string;
  weightKg?: string;
  heightCm?: string;
  bloodType?: string;
  pastIllnesses?: string;
  livingArrangement?: string;
  distanceToSchool?: string;
  fatherEducation?: string;
  motherEducation?: string;
  guardianName?: string;
  guardianRelation?: string;
  guardianEducation?: string;
  guardianJob?: string;
  isActive: boolean;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  ownerId: string;
  studentId: string;
  date: string;
  status: AttendanceStatus;
  arrivalNote: string;
  updatedAt: string;
}

export type ModuleDayKey = 'senin' | 'selasa' | 'rabu' | 'kamis' | 'sabtu';

export type ModuleDailyFocus =
  | 'topik_utama'
  | 'hafalan_doa'
  | 'motorik'
  | 'eksperimen_sains'
  | 'pembiasaan'
  | 'kreativitas';

export interface ModuleDayMeta {
  key: ModuleDayKey;
  label: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Sabtu';
  defaultFocus: ModuleDailyFocus;
}

export const MODULE_DAYS: readonly ModuleDayMeta[] = [
  { key: 'senin', label: 'Senin', defaultFocus: 'topik_utama' },
  { key: 'selasa', label: 'Selasa', defaultFocus: 'eksperimen_sains' },
  { key: 'rabu', label: 'Rabu', defaultFocus: 'motorik' },
  { key: 'kamis', label: 'Kamis', defaultFocus: 'kreativitas' },
  { key: 'sabtu', label: 'Sabtu', defaultFocus: 'hafalan_doa' },
] as const;

export const MODULE_DAILY_FOCUS_OPTIONS: ReadonlyArray<{
  value: ModuleDailyFocus;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'topik_utama',
    label: 'Topik Utama & Proyek',
    shortLabel: 'Topik Utama',
    description: 'Eksplorasi konsep inti topik pekan melalui bermain bermakna dan proyek.',
  },
  {
    value: 'hafalan_doa',
    label: 'Hafalan & Doa Harian',
    shortLabel: 'Hafalan & Doa',
    description: 'Selingan penguatan hafalan surat pendek, hadits pilihan, dan doa harian anak.',
  },
  {
    value: 'motorik',
    label: 'Permainan Motorik',
    shortLabel: 'Motorik',
    description: 'Latihan keseimbangan, kelincahan, koordinasi kasar, dan motorik halus.',
  },
  {
    value: 'eksperimen_sains',
    label: 'Eksperimen Sains',
    shortLabel: 'Sains',
    description: 'Percobaan sederhana mengamati sebab-akibat, alam, dan rasa ingin tahu anak.',
  },
  {
    value: 'pembiasaan',
    label: 'Pembiasaan Sekolah & Rumah',
    shortLabel: 'Pembiasaan',
    description: 'Praktik adab, kemandirian, kebersihan, dan tindak lanjut kebiasaan baik di rumah.',
  },
  {
    value: 'kreativitas',
    label: 'Seni & Kreativitas',
    shortLabel: 'Kreativitas',
    description: 'Karya bebas loose parts, kolase, musik, drama, dan ekspresi imajinasi anak.',
  },
] as const;

export function getModuleDailyFocusLabel(focus: ModuleDailyFocus): string {
  return (
    MODULE_DAILY_FOCUS_OPTIONS.find((opt) => opt.value === focus)?.label ?? 'Topik Utama & Proyek'
  );
}

export function getModuleDailyFocusShortLabel(focus: ModuleDailyFocus): string {
  return (
    MODULE_DAILY_FOCUS_OPTIONS.find((opt) => opt.value === focus)?.shortLabel ?? 'Topik Utama'
  );
}

export interface DailyLessonPlan {
  dayKey: ModuleDayKey;
  dayLabel: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Sabtu';
  focusType: ModuleDailyFocus;
  activityTitle: string;
  materials: string;
  sparkQuestions: string;
  openingSteps: string;
  coreUnderstand: string;
  coreApply: string;
  coreReflect: string;
  closingSteps: string;
  homeHabitNote: string;
}

export function createEmptyDailyPlan(dayMeta: ModuleDayMeta): DailyLessonPlan {
  return {
    dayKey: dayMeta.key,
    dayLabel: dayMeta.label,
    focusType: dayMeta.defaultFocus,
    activityTitle: '',
    materials: '',
    sparkQuestions: '',
    openingSteps: '',
    coreUnderstand: '',
    coreApply: '',
    coreReflect: '',
    closingSteps: '',
    homeHabitNote: '',
  };
}

export function isDailyPlanFilled(plan: Partial<DailyLessonPlan> | null | undefined): boolean {
  if (!plan) return false;
  return Boolean(
    plan.activityTitle?.trim() ||
      plan.openingSteps?.trim() ||
      plan.coreUnderstand?.trim() ||
      plan.coreApply?.trim() ||
      plan.coreReflect?.trim() ||
      plan.closingSteps?.trim()
  );
}

const VALID_FOCUS_SET = new Set<string>(MODULE_DAILY_FOCUS_OPTIONS.map((o) => o.value));

export function normalizeDailyPlans(
  rawPlans?: Array<Partial<DailyLessonPlan>> | null,
  legacyFallback?: {
    title?: string;
    subtopic?: string;
    materials?: string;
    sparkQuestions?: string;
    openingSteps?: string;
    coreUnderstand?: string;
    coreApply?: string;
    coreReflect?: string;
    closingSteps?: string;
  }
): DailyLessonPlan[] {
  const inputList = Array.isArray(rawPlans) ? rawPlans : [];

  return MODULE_DAYS.map((dayMeta, index) => {
    const matched =
      inputList.find(
        (item) =>
          item?.dayKey === dayMeta.key ||
          (typeof item?.dayLabel === 'string' &&
            item.dayLabel.trim().toLowerCase() === dayMeta.label.toLowerCase())
      ) ??
      (inputList.length === MODULE_DAYS.length ? inputList[index] : undefined);

    const focusRaw = typeof matched?.focusType === 'string' ? matched.focusType.trim() : '';
    const focusType: ModuleDailyFocus = VALID_FOCUS_SET.has(focusRaw)
      ? (focusRaw as ModuleDailyFocus)
      : dayMeta.defaultFocus;

    const useLegacyForMonday = index === 0 && inputList.length === 0 && Boolean(legacyFallback);

    return {
      dayKey: dayMeta.key,
      dayLabel: dayMeta.label,
      focusType,
      activityTitle: String(
        matched?.activityTitle ??
          (useLegacyForMonday ? legacyFallback?.subtopic || legacyFallback?.title || '' : '')
      ),
      materials: String(
        matched?.materials ?? (useLegacyForMonday ? legacyFallback?.materials || '' : '')
      ),
      sparkQuestions: String(
        matched?.sparkQuestions ?? (useLegacyForMonday ? legacyFallback?.sparkQuestions || '' : '')
      ),
      openingSteps: String(
        matched?.openingSteps ?? (useLegacyForMonday ? legacyFallback?.openingSteps || '' : '')
      ),
      coreUnderstand: String(
        matched?.coreUnderstand ?? (useLegacyForMonday ? legacyFallback?.coreUnderstand || '' : '')
      ),
      coreApply: String(
        matched?.coreApply ?? (useLegacyForMonday ? legacyFallback?.coreApply || '' : '')
      ),
      coreReflect: String(
        matched?.coreReflect ?? (useLegacyForMonday ? legacyFallback?.coreReflect || '' : '')
      ),
      closingSteps: String(
        matched?.closingSteps ?? (useLegacyForMonday ? legacyFallback?.closingSteps || '' : '')
      ),
      homeHabitNote: String(matched?.homeHabitNote ?? ''),
    };
  });
}

export interface LessonModule {
  id: string;
  ownerId: string;
  title: string;
  subtopic: string;
  ageGroup: string;
  weekLabel: string;
  dateRange: string;
  dplDimensions: string[];
  cpElements: string[];
  learningObjectives: string[];
  pedagogyModel: string;
  materials: string;
  sparkQuestions: string;
  openingSteps: string;
  coreUnderstand: string;
  coreApply: string;
  coreReflect: string;
  closingSteps: string;
  assessmentPlan: string;
  dailyPlans: DailyLessonPlan[];
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentEntry {
  id: string;
  ownerId: string;
  studentId: string;
  moduleId: string | null;
  semester: string;
  observedDate: string;
  instrumentType: InstrumentType;
  cpElement: string;
  dplDimensions: string[];
  title: string;
  observationNotes: string;
  childQuote: string;
  checklistStatus: '' | 'Muncul' | 'Belum Muncul';
  teacherAnalysis: string;
  attachmentFileIds: string[];
  createdAt: string;
}

export interface SemesterReport {
  id: string;
  ownerId: string;
  studentId: string;
  semester: string;
  academicYear: string;
  narrativeAgama: string;
  narrativeJatiDiri: string;
  narrativeLiterasiSteam: string;
  narrativeP5?: string;
  reflectionParents: string;
  heightCm?: string;
  heightNote?: string;
  weightKg?: string;
  weightNote?: string;
  photoAgamaFileId?: string | null;
  photoJatiDiriFileId?: string | null;
  photoSteamFileId?: string | null;
  photoP5FileId?: string | null;
  photoAgamaFileIds?: string[];
  photoJatiDiriFileIds?: string[];
  photoSteamFileIds?: string[];
  photoP5FileIds?: string[];
  cpChecklistIds?: string[];
  cpChecklistLevels?: Record<string, ChecklistDevelopmentLevel>;
  status: 'draf' | 'final';
  updatedAt: string;
}

export interface TelegramChannelConfig {
  id: string;
  label: string;
  chatId: string;
  accessHash?: string;
  categories: FileCategory[];
  isDefault: boolean;
}

export interface MediaFileRecord {
  id: string;
  ownerId: string;
  studentId: string | null;
  moduleId: string | null;
  assessmentId: string | null;
  category: FileCategory;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storageProvider: 'telegram' | 'preview_local';
  telegramFileId: string | null;
  telegramMessageId: number | null;
  telegramChannelId?: string | null;
  telegramChannelLabel?: string | null;
  localPath: string | null;
  caption: string;
  createdAt: string;
}

export interface IntegrationStatus {
  supabaseConfigured: boolean;
  telegramConfigured: boolean;
  telegramHasSession?: boolean;
  geminiConfigured: boolean;
  authRequired: boolean;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  telegramChannels?: Array<{
    id: string;
    label: string;
    chatId: string;
    categories: FileCategory[];
    isDefault: boolean;
  }>;
}

export interface TelegramMigrationSummary {
  attemptedCount: number;
  pushedCount: number;
  failedCount: number;
  updatedFiles: MediaFileRecord[];
  errors: Array<{ fileId: string; fileName: string; message: string }>;
  autoCreatedChannelLabel: string | null;
  autoPickedChannelLabel: string | null;
}

export type AiProviderType = 'gemini' | 'groq' | 'openai' | 'openai_compatible';
export type AiFailoverMode = 'auto' | 'primary_only';

export interface AiProviderKeyPublicEntry {
  id: string;
  label: string;
  provider: AiProviderType;
  model: string;
  baseUrl?: string;
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyPreview: string;
}

export interface AiProviderKeyInput {
  id?: string;
  label: string;
  provider: AiProviderType;
  model: string;
  baseUrl?: string;
  enabled: boolean;
  apiKey?: string;
  clearApiKey?: boolean;
}

export interface AiBackupStatus {
  enabled: boolean;
  cloudEntriesCount: number;
  storageMode: 'supabase' | 'missing_column' | 'local_only';
  updatedAt?: string;
  message?: string;
}

export interface AiConnectionPublicConfig {
  failoverMode: AiFailoverMode;
  useServerGeminiFallback: boolean;
  serverGeminiAvailable: boolean;
  entries: AiProviderKeyPublicEntry[];
  backupStatus?: AiBackupStatus;
}

export interface AiTestResult {
  ok: boolean;
  provider: AiProviderType;
  model: string;
  latencyMs: number;
  message: string;
}

export interface ConnectionSettingsPublicView {
  supabase: {
    url: string;
    anonKey: string;
    hasServiceRoleKey: boolean;
    serviceRolePreview: string;
    source: 'env' | 'config' | 'none';
  };
  telegram: {
    apiId: string;
    hasApiHash: boolean;
    apiHashPreview: string;
    hasSession: boolean;
    sessionPreview: string;
    accountLabel: string;
    autoConnectOnBoot?: boolean;
    source: 'env' | 'config' | 'none';
    channels: TelegramChannelConfig[];
    backupStatus?: {
      enabled: boolean;
      hasCloudSession: boolean;
      cloudChannelsCount: number;
      storageMode: 'supabase' | 'missing_column' | 'local_only';
      updatedAt?: string;
      message?: string;
    };
  };
  ai: AiConnectionPublicConfig;
}

export interface SupabaseTestResult {
  ok: boolean;
  authReachable: boolean;
  databaseReachable: boolean;
  tablesChecked: Array<{ name: string; exists: boolean }>;
  message: string;
}

export interface TelegramDialogChannel {
  chatId: string;
  accessHash?: string;
  title: string;
  isPrivate: boolean;
  participantsCount?: number;
}

export interface TelegramTestResult {
  ok: boolean;
  channelTitle?: string;
  messageId?: number;
  message: string;
}

export type DocxTemplateType = 'rapor' | 'rapor_pm' | 'modul' | 'biodata';

export interface DocxTemplateInfo {
  type: DocxTemplateType;
  label: string;
  description: string;
  source: 'default' | 'custom';
  fileName: string;
  fileSize: number;
  updatedAt: string;
  detectedPlaceholders: string[];
  conversionSummary?: {
    convertedCount: number;
    convertedTags: string[];
    fontApplied: boolean;
  };
}

export interface PlaceholderGuideItem {
  key: string;
  token: string;
  label: string;
  sample: string;
}

export interface DocxTemplateListResponse {
  templates: DocxTemplateInfo[];
  guides: Record<DocxTemplateType, PlaceholderGuideItem[]>;
}

export interface WorshipItem {
  id: string;
  ownerId: string;
  category: WorshipCategory;
  title: string;
  targetNote: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface WorshipRecord {
  id: string;
  ownerId: string;
  studentId: string;
  worshipItemId: string;
  recordedDate: string;
  semester: string;
  achievement: WorshipAchievement;
  teacherNote: string;
  updatedAt: string;
}

export interface WorkspaceSnapshot {
  profile: TeacherProfile;
  students: Student[];
  attendance: AttendanceRecord[];
  modules: LessonModule[];
  assessments: AssessmentEntry[];
  reports: SemesterReport[];
  files: MediaFileRecord[];
  worshipItems: WorshipItem[];
  worshipRecords: WorshipRecord[];
  worshipStorageMode?: 'supabase' | 'server_fallback';
  moduleDailyStorageMode?: 'supabase' | 'server_fallback';
  autoMigrationSummary?: TelegramMigrationSummary;
  telegramRestored?: boolean;
}
