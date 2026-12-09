import type {
  AiFailoverMode,
  AiProviderKeyInput,
  AiProviderType,
  AiTestResult,
  AssessmentEntry,
  AttendanceRecord,
  AttendanceStatus,
  ChecklistDevelopmentLevel,
  ConnectionSettingsPublicView,
  DailyLessonPlan,
  DocxTemplateInfo,
  DocxTemplateListResponse,
  DocxTemplateType,
  FileCategory,
  IntegrationStatus,
  LessonModule,
  MediaFileRecord,
  SemesterReport,
  Student,
  SupabaseTestResult,
  TeacherProfile,
  TelegramChannelConfig,
  TelegramDialogChannel,
  TelegramMigrationSummary,
  TelegramTestResult,
  WorkspaceSnapshot,
  WorshipAchievement,
  WorshipCategory,
  WorshipItem,
  WorshipRecord,
} from '../types/paud';

let activeToken: string | null = null;

export function setAuthToken(token: string | null) {
  activeToken = token;
}

export function getAuthHeaders(): Record<string, string> {
  return activeToken ? { Authorization: `Bearer ${activeToken}` } : {};
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

function parseFilenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = header.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
  if (!match?.[1]) return fallback;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

async function requestBlob(
  url: string,
  init?: RequestInit,
  fallbackName = 'dokumen.docx'
): Promise<{ blob: Blob; fileName: string }> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...getAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      (errData as { error?: string }).error || `Gagal mengunduh dokumen (${res.status})`
    );
  }

  const blob = await res.blob();
  const fileName = parseFilenameFromDisposition(
    res.headers.get('Content-Disposition'),
    fallbackName
  );
  return { blob, fileName };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const api = {
  getStatus: () => requestJson<IntegrationStatus>('/api/status'),
  getConnectionSettings: () =>
    requestJson<ConnectionSettingsPublicView>('/api/settings/connections'),
  saveSupabaseSettings: (payload: {
    url: string;
    anonKey: string;
    serviceRoleKey?: string;
    clearServiceRoleKey?: boolean;
  }) =>
    requestJson<ConnectionSettingsPublicView>('/api/settings/supabase', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testSupabaseSettings: (payload: {
    url?: string;
    anonKey?: string;
    serviceRoleKey?: string;
  }) =>
    requestJson<SupabaseTestResult>('/api/settings/supabase/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveAiSettings: (payload: {
    failoverMode: AiFailoverMode;
    useServerGeminiFallback: boolean;
    entries: AiProviderKeyInput[];
  }) =>
    requestJson<ConnectionSettingsPublicView>('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testAiProvider: (payload: {
    id?: string;
    label?: string;
    provider: AiProviderType;
    model: string;
    baseUrl?: string;
    apiKey?: string;
  }) =>
    requestJson<AiTestResult>('/api/settings/ai/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveTelegramApiCredentials: (payload: { apiId: string; apiHash?: string }) =>
    requestJson<ConnectionSettingsPublicView>('/api/settings/telegram/credentials', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  sendTelegramOtp: (payload: { apiId?: string; apiHash?: string; phoneNumber: string }) =>
    requestJson<{ loginToken: string; isCodeViaApp: boolean }>(
      '/api/settings/telegram/send-code',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  verifyTelegramOtp: (payload: { loginToken: string; phoneCode: string; password?: string }) =>
    requestJson<{
      ok: boolean;
      needsPassword?: boolean;
      accountLabel?: string;
      migration?: TelegramMigrationSummary | null;
      settings: ConnectionSettingsPublicView;
    }>('/api/settings/telegram/verify-code', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  connectTelegramStringSession: (payload: {
    apiId?: string;
    apiHash?: string;
    stringSession: string;
  }) =>
    requestJson<{
      ok: boolean;
      accountLabel: string;
      migration?: TelegramMigrationSummary | null;
      settings: ConnectionSettingsPublicView;
    }>('/api/settings/telegram/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportTelegramStringSession: () =>
    requestJson<{
      stringSession: string;
      accountLabel: string;
    }>('/api/settings/telegram/session/export'),
  disconnectTelegramSession: () =>
    requestJson<ConnectionSettingsPublicView>('/api/settings/telegram/disconnect', {
      method: 'POST',
    }),
  reconnectTelegramSession: () =>
    requestJson<{
      ok: boolean;
      accountLabel?: string;
      message: string;
      settings: ConnectionSettingsPublicView;
    }>('/api/settings/telegram/reconnect', {
      method: 'POST',
    }),
  listTelegramAccountChannels: () =>
    requestJson<{ channels: TelegramDialogChannel[] }>('/api/settings/telegram/dialogs'),
  createTelegramPrivateChannel: (payload: {
    title: string;
    about?: string;
    categories?: FileCategory[];
    isDefault?: boolean;
  }) =>
    requestJson<{
      channel: TelegramChannelConfig;
      allChannels: TelegramChannelConfig[];
      migration?: TelegramMigrationSummary | null;
      settings: ConnectionSettingsPublicView;
    }>('/api/settings/telegram/channels/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveTelegramChannels: (channels: TelegramChannelConfig[]) =>
    requestJson<{
      settings: ConnectionSettingsPublicView;
      migration?: TelegramMigrationSummary | null;
    }>('/api/settings/telegram/channels', {
      method: 'PUT',
      body: JSON.stringify({ channels }),
    }),
  testTelegramChannel: (payload: { chatId: string; label?: string }) =>
    requestJson<TelegramTestResult>('/api/settings/telegram/channels/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  pushLocalFilesToTelegram: () =>
    requestJson<TelegramMigrationSummary>('/api/telegram/push-local', {
      method: 'POST',
    }),
  syncTelegramChannel: (payload: { channelId: string; limit?: number }) =>
    requestJson<{
      imported: MediaFileRecord[];
      skippedCount: number;
      totalScanned: number;
    }>('/api/telegram/channels/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getWorkspace: () => requestJson<WorkspaceSnapshot>('/api/workspace'),
  updateProfile: (payload: Partial<TeacherProfile>) =>
    requestJson<TeacherProfile>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  saveStudent: (payload: Omit<Student, 'id' | 'ownerId' | 'createdAt'> & { id?: string }) =>
    requestJson<Student>(payload.id ? `/api/students/${payload.id}` : '/api/students', {
      method: payload.id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    }),
  deleteStudent: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/students/${id}`, { method: 'DELETE' }),
  batchUpdateStudentsStatus: (studentIds: string[], isActive: boolean) =>
    requestJson<{ updatedCount: number; students: Student[] }>('/api/students/batch-status', {
      method: 'POST',
      body: JSON.stringify({ studentIds, isActive }),
    }),
  batchDeleteStudents: (studentIds: string[]) =>
    requestJson<{ ok: boolean; deletedCount: number }>('/api/students/batch-delete', {
      method: 'POST',
      body: JSON.stringify({ studentIds }),
    }),
  importStudentsBatch: (
    rows: Array<
      Partial<Student> & {
        fullName: string;
        action?: 'create' | 'update' | 'skip';
      }
    >
  ) =>
    requestJson<{
      createdCount: number;
      updatedCount: number;
      skippedCount: number;
      students: Student[];
    }>('/api/students/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }),
  saveAttendanceBatch: (
    date: string,
    entries: Array<{ studentId: string; status: AttendanceStatus; arrivalNote: string }>
  ) =>
    requestJson<AttendanceRecord[]>('/api/attendance/batch', {
      method: 'PUT',
      body: JSON.stringify({ date, entries }),
    }),
  saveModule: async (
    payload: Omit<LessonModule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<{ module: LessonModule; moduleDailyStorageMode?: 'supabase' | 'server_fallback' }> => {
    const res = await fetch(payload.id ? `/api/modules/${payload.id}` : '/api/modules', {
      method: payload.id ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Permintaan gagal (${res.status})`);
    }
    const headerMode = res.headers.get('X-Module-Daily-Storage');
    const moduleDailyStorageMode =
      headerMode === 'supabase' || headerMode === 'server_fallback' ? headerMode : undefined;
    return {
      module: data as LessonModule,
      moduleDailyStorageMode,
    };
  },
  deleteModule: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/modules/${id}`, { method: 'DELETE' }),
  saveAssessment: (
    payload: Omit<AssessmentEntry, 'id' | 'ownerId' | 'createdAt'> & { id?: string }
  ) =>
    requestJson<AssessmentEntry>(
      payload.id ? `/api/assessments/${payload.id}` : '/api/assessments',
      {
        method: payload.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      }
    ),
  deleteAssessment: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/assessments/${id}`, { method: 'DELETE' }),
  saveReport: (payload: Omit<SemesterReport, 'id' | 'ownerId' | 'updatedAt'> & { id?: string }) =>
    requestJson<SemesterReport>('/api/reports', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  uploadMultipartFile: async (params: {
    file: File;
    category: FileCategory;
    caption?: string;
    studentId?: string | null;
    moduleId?: string | null;
    assessmentId?: string | null;
    channelId?: string | null;
  }): Promise<MediaFileRecord> => {
    const form = new FormData();
    form.append('file', params.file);
    form.append('category', params.category);
    if (params.caption) form.append('caption', params.caption);
    if (params.studentId) form.append('studentId', params.studentId);
    if (params.moduleId) form.append('moduleId', params.moduleId);
    if (params.assessmentId) form.append('assessmentId', params.assessmentId);
    if (params.channelId) form.append('channelId', params.channelId);

    const res = await fetch('/api/files/upload', {
      method: 'POST',
      headers: {
        ...getAuthHeaders(),
      },
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || 'Gagal mengunggah berkas.');
    }
    return data as MediaFileRecord;
  },
  archiveTextDocument: (params: {
    fileName: string;
    mimeType: string;
    textContent: string;
    category: FileCategory;
    caption: string;
    studentId?: string | null;
    moduleId?: string | null;
    channelId?: string | null;
  }) =>
    requestJson<MediaFileRecord>('/api/files/upload', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  deleteFile: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/files/${id}`, { method: 'DELETE' }),
  generateModulAi: (payload: {
    topic: string;
    ageGroup: string;
    weekLabel?: string;
    pedagogyModel?: string;
    selectedDpl?: string[];
    preferredAiEntryId?: string;
  }) =>
    requestJson<{
      title: string;
      subtopic: string;
      pedagogyModel: string;
      dplDimensions: string[];
      cpElements: string[];
      learningObjectives: string[];
      materials: string;
      sparkQuestions: string;
      openingSteps: string;
      coreUnderstand: string;
      coreApply: string;
      coreReflect: string;
      closingSteps: string;
      assessmentPlan: string;
      dailyPlans: DailyLessonPlan[];
      aiMeta?: {
        label: string;
        provider: AiProviderType;
        model: string;
        failoverUsed: boolean;
        attempts: number;
      };
    }>('/api/ai/modul-ajar', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  generateRaporAi: (payload: {
    student: Student;
    semester: string;
    assessments: AssessmentEntry[];
    attendanceSummary: { hadir: number; izin: number; sakit: number; alpha: number };
    cpChecklistIds?: string[];
    cpChecklistLevels?: Record<string, ChecklistDevelopmentLevel>;
    sourceMode?: 'assessments_and_checklist' | 'checklist_only';
    preferredAiEntryId?: string;
  }) =>
    requestJson<{
      narrativeAgama: string;
      narrativeJatiDiri: string;
      narrativeLiterasiSteam: string;
      narrativeP5: string;
      reflectionParents: string;
      aiMeta?: {
        label: string;
        provider: AiProviderType;
        model: string;
        failoverUsed: boolean;
        attempts: number;
      };
    }>('/api/ai/narasi-rapor', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTemplates: () => requestJson<DocxTemplateListResponse>('/api/templates'),
  downloadTemplate: (type: DocxTemplateType) =>
    requestBlob(`/api/templates/${type}/download`, undefined, `template_${type}.docx`),
  previewTemplate: (type: DocxTemplateType, mode: 'sample' | 'raw') =>
    requestBlob(
      `/api/templates/${type}/preview?mode=${mode}`,
      undefined,
      `pratinjau_${type}_${mode}.docx`
    ),
  uploadTemplate: async (
    type: DocxTemplateType,
    file: File,
    options?: { convertPlaceholders?: boolean; applyFonts?: boolean }
  ): Promise<DocxTemplateInfo> => {
    const form = new FormData();
    form.append('file', file);
    form.append(
      'convertPlaceholders',
      options?.convertPlaceholders === false ? 'false' : 'true'
    );
    form.append('applyFonts', options?.applyFonts === false ? 'false' : 'true');
    const res = await fetch(`/api/templates/${type}/upload`, {
      method: 'POST',
      headers: {
        ...getAuthHeaders(),
      },
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || 'Gagal mengunggah template DOCX.');
    }
    return data as DocxTemplateInfo;
  },
  reformatTemplate: (
    type: DocxTemplateType,
    options?: { convertPlaceholders?: boolean; applyFonts?: boolean }
  ) =>
    requestJson<DocxTemplateInfo>(`/api/templates/${type}/reformat`, {
      method: 'POST',
      body: JSON.stringify({
        convertPlaceholders: options?.convertPlaceholders !== false,
        applyFonts: options?.applyFonts !== false,
      }),
    }),
  resetTemplate: (type: DocxTemplateType) =>
    requestJson<DocxTemplateInfo>(`/api/templates/${type}`, { method: 'DELETE' }),
  syncRaporPmFromMerdeka: () =>
    requestJson<DocxTemplateInfo>('/api/templates/rapor_pm/sync-from-rapor', {
      method: 'POST',
    }),
  exportRaporDocx: (payload: {
    studentId: string;
    reportDraft?: Partial<SemesterReport>;
    templateType?: 'rapor' | 'rapor_pm';
  }) =>
    requestBlob(
      '/api/export/rapor',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, archiveToTelegram: false }),
      },
      payload.templateType === 'rapor_pm' ? 'rapor_pm_anak.docx' : 'rapor_anak.docx'
    ),
  archiveRaporDocx: (payload: {
    studentId: string;
    reportDraft?: Partial<SemesterReport>;
    templateType?: 'rapor' | 'rapor_pm';
  }) =>
    requestJson<{ file: MediaFileRecord }>('/api/export/rapor', {
      method: 'POST',
      body: JSON.stringify({ ...payload, archiveToTelegram: true }),
    }),
  exportRaporBulkZip: (templateType: 'rapor' | 'rapor_pm' = 'rapor') =>
    requestBlob(
      `/api/export/rapor/bulk?templateType=${encodeURIComponent(templateType)}`,
      undefined,
      templateType === 'rapor_pm' ? 'rapor_pm_kelas.zip' : 'rapor_kelas.zip'
    ),
  exportModulDocx: (payload: { moduleId?: string; moduleDraft?: Partial<LessonModule> }) =>
    requestBlob(
      '/api/export/modul',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, archiveToTelegram: false }),
      },
      'modul_ajar.docx'
    ),
  archiveModulDocx: (payload: { moduleId?: string; moduleDraft?: Partial<LessonModule> }) =>
    requestJson<{ file: MediaFileRecord }>('/api/export/modul', {
      method: 'POST',
      body: JSON.stringify({ ...payload, archiveToTelegram: true }),
    }),
  exportBiodataDocx: (payload: { studentId: string }) =>
    requestBlob(
      '/api/export/biodata',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, archiveToTelegram: false }),
      },
      'biodata_anak.docx'
    ),
  archiveBiodataDocx: (payload: { studentId: string }) =>
    requestJson<{ file: MediaFileRecord }>('/api/export/biodata', {
      method: 'POST',
      body: JSON.stringify({ ...payload, archiveToTelegram: true }),
    }),
  exportBiodataBulkZip: (studentIds?: string[]) =>
    studentIds && studentIds.length > 0
      ? requestBlob(
          '/api/export/biodata/bulk',
          {
            method: 'POST',
            body: JSON.stringify({ studentIds }),
          },
          'biodata_terpilih.zip'
        )
      : requestBlob('/api/export/biodata/bulk', undefined, 'biodata_kelas.zip'),
  exportRosterDocx: (payload: {
    ageGroup?: string;
    gender?: 'all' | 'L' | 'P';
    activeOnly?: boolean;
    search?: string;
  }) =>
    requestBlob(
      '/api/export/roster-docx',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      'daftar_nama_anak.docx'
    ),
  saveWorshipItem: (payload: {
    id?: string;
    category: WorshipCategory;
    title: string;
    targetNote: string;
    sortOrder?: number;
    isActive?: boolean;
  }) =>
    requestJson<{ item: WorshipItem; worshipStorageMode: 'supabase' | 'server_fallback' }>(
      payload.id ? `/api/worship/items/${payload.id}` : '/api/worship/items',
      {
        method: payload.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      }
    ),
  deleteWorshipItem: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/worship/items/${id}`, { method: 'DELETE' }),
  saveWorshipBatch: (payload: {
    recordedDate: string;
    worshipItemId: string;
    semester: string;
    entries: Array<{
      studentId: string;
      achievement: WorshipAchievement | null;
      teacherNote: string;
    }>;
  }) =>
    requestJson<{
      savedRecords: WorshipRecord[];
      removedStudentIds: string[];
      worshipStorageMode: 'supabase' | 'server_fallback';
    }>('/api/worship/records/batch', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
