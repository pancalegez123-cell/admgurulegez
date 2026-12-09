import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  ClipboardList,
  FileCheck2,
  Home,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type {
  AssessmentEntry,
  AttendanceRecord,
  IntegrationStatus,
  LessonModule,
  MediaFileRecord,
  SemesterReport,
  Student,
  TeacherProfile,
  WorkspaceSnapshot,
  WorshipItem,
  WorshipRecord,
} from './types/paud';
import { api, setAuthToken } from './lib/api';
import { getSupabaseClient } from './lib/supabaseClient';
import { OverviewView, type NavSection } from './components/OverviewView';
import { AttendanceView } from './components/StudentsAttendanceView';
import { StudentRosterView } from './components/StudentRosterView';
import { ModulesView } from './components/ModulesView';
import { AssessmentsView } from './components/AssessmentsView';
import { WorshipJournalView } from './components/WorshipJournalView';
import { ReportsView } from './components/ReportsView';
import { VaultView } from './components/VaultView';
import { ProfileView } from './components/ProfileView';
import { QuickObservationModal } from './components/QuickObservationModal';
import { ConnectionSettingsPanel } from './components/ConnectionSettingsPanel';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Home }> = [
  { id: 'overview', label: 'Beranda', icon: Home },
  { id: 'attendance', label: 'Absensi', icon: CalendarCheck },
  { id: 'students', label: 'Daftar Siswa', icon: Users },
  { id: 'modules', label: 'Modul Ajar', icon: BookOpen },
  { id: 'assessments', label: 'Asesmen', icon: ClipboardList },
  { id: 'worship', label: 'Jurnal Doa & Hafalan', icon: BookOpenCheck },
  { id: 'reports', label: 'Rapor Semester', icon: FileCheck2 },
  { id: 'vault', label: 'Brankas Berkas', icon: Archive },
  { id: 'profile', label: 'Profil & Pengaturan', icon: Settings },
];

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Beranda Buku Kerja',
  attendance: 'Absensi Kehadiran Harian',
  students: 'Daftar Siswa & Manajemen Biodata',
  modules: 'Modul Ajar Pembelajaran Mendalam',
  assessments: 'Asesmen Autentik',
  worship: 'Jurnal Penilaian Doa, Hafalan & Sholat',
  reports: 'Rapor Narasi Semester',
  vault: 'Brankas Dokumentasi & Channel Privat',
  profile: 'Profil Satuan & Pengaturan Koneksi',
};

export default function App() {
  const [status, setStatus] = useState<IntegrationStatus>({
    supabaseConfigured: false,
    telegramConfigured: false,
    geminiConfigured: true,
    authRequired: false,
  });
  const [checkingSession, setCheckingSession] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);

  // Supabase Auth Form State
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickObserveOpen, setQuickObserveOpen] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('paud-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem('paud-theme', theme);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);

  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadWorkspaceData = useCallback(async () => {
    setLoadError(null);
    try {
      const snap = await api.getWorkspace();
      setWorkspace(snap);
      const summary = snap.autoMigrationSummary;
      if (
        snap.telegramRestored ||
        summary?.autoCreatedChannelLabel ||
        summary?.autoPickedChannelLabel
      ) {
        api.getStatus().then(setStatus).catch(() => {});
      }
      if (summary) {
        if (summary.pushedCount > 0) {
          const chNote = summary.autoCreatedChannelLabel
            ? ` ke channel baru "${summary.autoCreatedChannelLabel}"`
            : summary.autoPickedChannelLabel
              ? ` ke channel "${summary.autoPickedChannelLabel}"`
              : ' ke channel Telegram';
          notify(
            `${summary.pushedCount} berkas/foto lokal otomatis terkirim${chNote}${
              summary.failedCount > 0 ? ` (${summary.failedCount} gagal)` : '.'
            }`,
            summary.failedCount > 0 && summary.pushedCount === 0
          );
        } else if (summary.autoCreatedChannelLabel) {
          notify(
            `Channel privat "${summary.autoCreatedChannelLabel}" otomatis disiapkan sebagai arsip utama.`
          );
        } else if (summary.failedCount > 0 && summary.errors[0]) {
          notify(`Sinkronisasi otomatis tertahan: ${summary.errors[0].message}`, true);
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memuat data buku kerja.';
      if (msg.includes('Sesi masuk belum valid')) {
        setAuthToken(null);
        setNeedsLogin(true);
        return;
      }
      setLoadError(msg);
    }
  }, [notify]);

  const refreshStatus = useCallback(async () => {
    try {
      const st = await api.getStatus();
      setStatus(st);
      const sbClient = getSupabaseClient(st.supabaseUrl, st.supabaseAnonKey);
      if (st.authRequired && sbClient) {
        const { data } = await sbClient.auth.getSession();
        const token = data.session?.access_token ?? null;
        setAuthToken(token);
        if (!token) {
          setSetupModalOpen(false);
          setNeedsLogin(true);
          return;
        }
      }
      await loadWorkspaceData();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Gagal memperbarui status koneksi.',
        true
      );
    }
  }, [loadWorkspaceData, notify]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function bootstrap() {
      try {
        const st = await api.getStatus();
        if (!active) return;
        setStatus(st);

        const sbClient = getSupabaseClient(st.supabaseUrl, st.supabaseAnonKey);
        if (sbClient) {
          const { data: sub } = sbClient.auth.onAuthStateChange((_event, session) => {
            const token = session?.access_token ?? null;
            setAuthToken(token);
            if (token) {
              setNeedsLogin(false);
              loadWorkspaceData();
            }
          });
          unsubscribe = () => sub.subscription.unsubscribe();
        }

        if (st.authRequired && sbClient) {
          const { data } = await sbClient.auth.getSession();
          const token = data.session?.access_token ?? null;
          setAuthToken(token);
          if (!token) {
            setNeedsLogin(true);
            setCheckingSession(false);
            return;
          }
        }

        await loadWorkspaceData();
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : 'Gagal menghubungi server aplikasi.'
          );
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    bootstrap();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [loadWorkspaceData]);

  const formatAuthError = (rawMessage: string): string => {
    const lower = rawMessage.toLowerCase();
    if (lower.includes('email not confirmed')) {
      return 'Email belum dikonfirmasi. Cek kotak masuk/spam email Anda, atau nonaktifkan "Confirm email" di Supabase Dashboard (Authentication > Providers > Email).';
    }
    if (lower.includes('invalid login credentials')) {
      return 'Email atau kata sandi belum cocok. Jika baru pertama kali menggunakan, silakan daftar akun guru terlebih dahulu.';
    }
    if (lower.includes('user already registered')) {
      return 'Email ini sudah terdaftar. Silakan masuk menggunakan kata sandi Anda.';
    }
    if (lower.includes('rate limit')) {
      return 'Batas pengiriman email Supabase tercapai. Tunggu beberapa menit atau nonaktifkan "Confirm email" di pengaturan Authentication Supabase.';
    }
    if (lower.includes('invalid api key') || lower.includes('apikey')) {
      return 'Kunci SUPABASE_ANON_KEY belum sesuai dengan proyek Supabase URL Anda.';
    }
    return rawMessage;
  };

  const handleSupabaseAuth = async (e: FormEvent) => {
    e.preventDefault();
    const sbClient = getSupabaseClient(status.supabaseUrl, status.supabaseAnonKey);
    if (!sbClient) return;
    setAuthLoading(true);
    setAuthMessage(null);
    try {
      if (authMode === 'login') {
        const { data, error } = await sbClient.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) throw error;
        setAuthToken(data.session?.access_token ?? null);
        setNeedsLogin(false);
        await loadWorkspaceData();
      } else {
        const { data, error } = await sbClient.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) throw error;
        if (data.session?.access_token) {
          setAuthToken(data.session.access_token);
          setNeedsLogin(false);
          await loadWorkspaceData();
        } else {
          setAuthMessage({
            text: 'Pendaftaran berhasil. Silakan cek email untuk tautan konfirmasi (atau matikan Confirm email di Supabase Auth) lalu masuk.',
            isError: false,
          });
          setAuthMode('login');
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? formatAuthError(error.message) : 'Autentikasi gagal.';
      setAuthMessage({ text: msg, isError: true });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    const sbClient = getSupabaseClient(status.supabaseUrl, status.supabaseAnonKey);
    if (!sbClient) return;
    await sbClient.auth.signOut();
    setAuthToken(null);
    setWorkspace(null);
    setNeedsLogin(true);
  };

  // Immutable state updaters
  const handleProfileSaved = (profile: TeacherProfile) => {
    setWorkspace((prev) => (prev ? { ...prev, profile } : prev));
  };

  const handleStudentSaved = (student: Student) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.students.some((s) => s.id === student.id);
      return {
        ...prev,
        students: exists
          ? prev.students.map((s) => (s.id === student.id ? student : s))
          : [...prev.students, student],
      };
    });
  };

  const handleStudentDeleted = (id: string) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        students: prev.students.filter((s) => s.id !== id),
        attendance: prev.attendance.filter((a) => a.studentId !== id),
        assessments: prev.assessments.filter((a) => a.studentId !== id),
        reports: prev.reports.filter((r) => r.studentId !== id),
        worshipRecords: prev.worshipRecords.filter((r) => r.studentId !== id),
      };
    });
  };

  const handleStudentsBulkImported = (students: Student[]) => {
    setWorkspace((prev) => (prev ? { ...prev, students } : prev));
  };

  const handleStudentsBatchStatus = (studentIds: string[], isActive: boolean) => {
    const idSet = new Set(studentIds);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.map((s) => (idSet.has(s.id) ? { ...s, isActive } : s)),
          }
        : prev
    );
  };

  const handleStudentsBatchDeleted = (studentIds: string[]) => {
    const idSet = new Set(studentIds);
    setWorkspace((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        students: prev.students.filter((s) => !idSet.has(s.id)),
        attendance: prev.attendance.filter((a) => !idSet.has(a.studentId)),
        assessments: prev.assessments.filter((a) => !idSet.has(a.studentId)),
        reports: prev.reports.filter((r) => !idSet.has(r.studentId)),
        worshipRecords: prev.worshipRecords.filter((r) => !idSet.has(r.studentId)),
      };
    });
  };

  const handleAttendanceSaved = (records: AttendanceRecord[]) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const keySet = new Set(records.map((r) => `${r.studentId}_${r.date}`));
      const remaining = prev.attendance.filter((a) => !keySet.has(`${a.studentId}_${a.date}`));
      return { ...prev, attendance: [...remaining, ...records] };
    });
  };

  const handleModuleSaved = (
    mod: LessonModule,
    moduleDailyStorageMode?: 'supabase' | 'server_fallback'
  ) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.modules.some((m) => m.id === mod.id);
      return {
        ...prev,
        modules: exists
          ? prev.modules.map((m) => (m.id === mod.id ? mod : m))
          : [mod, ...prev.modules],
        moduleDailyStorageMode: moduleDailyStorageMode ?? prev.moduleDailyStorageMode,
      };
    });
  };

  const handleModuleDeleted = (id: string) => {
    setWorkspace((prev) =>
      prev ? { ...prev, modules: prev.modules.filter((m) => m.id !== id) } : prev
    );
  };

  const handleAssessmentSaved = (
    entry: AssessmentEntry,
    uploadedFiles: MediaFileRecord[]
  ) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.assessments.some((a) => a.id === entry.id);
      return {
        ...prev,
        assessments: exists
          ? prev.assessments.map((a) => (a.id === entry.id ? entry : a))
          : [entry, ...prev.assessments],
        files: uploadedFiles.length > 0 ? [...uploadedFiles, ...prev.files] : prev.files,
      };
    });
  };

  const handleAssessmentDeleted = (id: string) => {
    setWorkspace((prev) =>
      prev ? { ...prev, assessments: prev.assessments.filter((a) => a.id !== id) } : prev
    );
  };

  const handleReportSaved = (report: SemesterReport) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.reports.some(
        (r) =>
          r.studentId === report.studentId &&
          r.semester === report.semester &&
          r.academicYear === report.academicYear
      );
      return {
        ...prev,
        reports: exists
          ? prev.reports.map((r) =>
              r.studentId === report.studentId &&
              r.semester === report.semester &&
              r.academicYear === report.academicYear
                ? report
                : r
            )
          : [...prev.reports, report],
      };
    });
  };

  const handleFileUploaded = (file: MediaFileRecord) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.files.some((f) => f.id === file.id);
      return {
        ...prev,
        files: exists
          ? prev.files.map((f) => (f.id === file.id ? file : f))
          : [file, ...prev.files],
      };
    });
    if (
      file.storageProvider === 'telegram' &&
      (!status.telegramConfigured ||
        (file.telegramChannelId &&
          !status.telegramChannels?.some((c) => c.chatId === file.telegramChannelId)))
    ) {
      api.getStatus().then(setStatus).catch(() => {});
    }
  };

  const handleFilesUpdated = (updatedFiles: MediaFileRecord[]) => {
    if (updatedFiles.length === 0) return;
    const map = new Map(updatedFiles.map((f) => [f.id, f]));
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            files: prev.files.map((f) => map.get(f.id) ?? f),
          }
        : prev
    );
  };

  const handleFilesSynced = (importedFiles: MediaFileRecord[]) => {
    setWorkspace((prev) => {
      if (!prev || importedFiles.length === 0) return prev;
      const existingIds = new Set(prev.files.map((f) => f.id));
      const newOnes = importedFiles.filter((f) => !existingIds.has(f.id));
      return { ...prev, files: [...newOnes, ...prev.files] };
    });
  };

  const handleFileDeleted = (id: string) => {
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            files: prev.files.filter((f) => f.id !== id),
            assessments: prev.assessments.map((a) => ({
              ...a,
              attachmentFileIds: a.attachmentFileIds.filter((fid) => fid !== id),
            })),
          }
        : prev
    );
  };

  const handleWorshipItemSaved = (
    item: WorshipItem,
    mode?: 'supabase' | 'server_fallback'
  ) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.worshipItems.some((i) => i.id === item.id);
      return {
        ...prev,
        worshipItems: exists
          ? prev.worshipItems.map((i) => (i.id === item.id ? item : i))
          : [...prev.worshipItems, item],
        ...(mode ? { worshipStorageMode: mode } : {}),
      };
    });
  };

  const handleWorshipItemDeleted = (id: string) => {
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            worshipItems: prev.worshipItems.filter((i) => i.id !== id),
            worshipRecords: prev.worshipRecords.filter((r) => r.worshipItemId !== id),
          }
        : prev
    );
  };

  const handleWorshipRecordsSaved = (payload: {
    worshipItemId: string;
    recordedDate: string;
    savedRecords: WorshipRecord[];
    removedStudentIds: string[];
    worshipStorageMode?: 'supabase' | 'server_fallback';
  }) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const touchedIds = new Set([
        ...payload.savedRecords.map((r) => r.studentId),
        ...payload.removedStudentIds,
      ]);
      const remaining = prev.worshipRecords.filter(
        (r) =>
          !(
            r.worshipItemId === payload.worshipItemId &&
            r.recordedDate === payload.recordedDate &&
            touchedIds.has(r.studentId)
          )
      );
      return {
        ...prev,
        worshipRecords: [...payload.savedRecords, ...remaining],
        ...(payload.worshipStorageMode
          ? { worshipStorageMode: payload.worshipStorageMode }
          : {}),
      };
    });
  };

  const renderThemeToggleButton = () => (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={theme === 'dark'}
      aria-label={theme === 'dark' ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
      title={theme === 'dark' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 transition-colors hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
    >
      {theme === 'dark' ? (
        <Sun className="h-3.5 w-3.5 text-[#E89D4F]" />
      ) : (
        <Moon className="h-3.5 w-3.5 text-[#2F6F5E]" />
      )}
      <span className="hidden sm:inline">{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
    </button>
  );

  if (checkingSession) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#FAF8F4] px-6 dark:bg-[#111513]">
        <div className="fixed top-4 right-4 z-30">{renderThemeToggleButton()}</div>
        <div className="w-full max-w-md space-y-3 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-8 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Membuka Buku Kerja Guru PAUD...
          </p>
          <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Menyiapkan modul ajar, daftar anak didik, dan catatan asesmen.
          </p>
        </div>
      </div>
    );
  }

  if (needsLogin && getSupabaseClient(status.supabaseUrl, status.supabaseAnonKey)) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#FAF8F4] px-4 py-12 dark:bg-[#111513]">
        <div className="fixed top-4 right-4 z-30">{renderThemeToggleButton()}</div>
        <div className="w-full max-w-md rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-8 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-xs font-medium text-[#2F6F5E] dark:text-[#57B89E]">
            Kurikulum Merdeka &amp; Pembelajaran Mendalam
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Buku Kerja Guru PAUD
          </h1>
          <p className="mt-2 text-sm text-[#5C645E] dark:text-[#A3AFA8]">
            Masuk menggunakan akun Supabase Anda untuk membuka administrasi kelas.
          </p>

          <form onSubmit={handleSupabaseAuth} className="mt-6 space-y-4">
            {authMessage && (
              <div
                role="alert"
                className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  authMessage.isError
                    ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200'
                    : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534] dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                }`}
              >
                {authMessage.text}
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Email Guru
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Kata Sandi
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-lg bg-[#2F6F5E] py-2.5 text-sm font-medium text-white hover:bg-[#25594B] disabled:opacity-60"
            >
              {authLoading
                ? 'Memproses...'
                : authMode === 'login'
                  ? 'Masuk ke Buku Kerja'
                  : 'Daftarkan Akun Guru'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setAuthMessage(null);
              setAuthMode((m) => (m === 'login' ? 'register' : 'login'));
            }}
            className="mt-4 w-full text-center text-xs font-medium text-[#2F6F5E] hover:underline dark:text-[#57B89E]"
          >
            {authMode === 'login'
              ? 'Belum punya akun? Daftar akun guru baru'
              : 'Sudah memiliki akun? Masuk di sini'}
          </button>
        </div>
      </div>
    );
  }

  if (loadError || !workspace) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#FAF8F4] px-6 py-12 dark:bg-[#111513]">
        <div className="fixed top-4 right-4 z-30">{renderThemeToggleButton()}</div>
        <div className="w-full max-w-md rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-8 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
          <h1 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Gagal Memuat Ruang Kerja
          </h1>
          <p className="mt-2 text-sm text-[#5C645E] dark:text-[#A3AFA8]">
            {loadError || 'Terjadi kendala saat mengambil data administrasi.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={loadWorkspaceData}
              className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white hover:bg-[#25594B]"
            >
              Muat Ulang Data
            </button>
            {!status.authRequired && (
              <button
                type="button"
                onClick={() => setSetupModalOpen(true)}
                className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                Pengaturan Koneksi Server
              </button>
            )}
            {status.authRequired && (
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                Kembali ke Halaman Masuk
              </button>
            )}
          </div>
        </div>

        {setupModalOpen && !status.authRequired && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/60 p-4 dark:bg-black/70">
            <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] dark:border-[#2C342F] dark:bg-[#111513]">
              <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-[#FFFFFF] px-5 py-3.5 dark:border-[#2C342F] dark:bg-[#181D1A]">
                <h2 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  Pengaturan Koneksi Server
                </h2>
                <button
                  type="button"
                  onClick={() => setSetupModalOpen(false)}
                  className="rounded-lg border border-[#E4DFD5] p-1.5 text-[#5C645E] dark:border-[#2C342F] dark:text-[#A3AFA8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5">
                <ConnectionSettingsPanel onStatusRefresh={refreshStatus} onNotify={notify} />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#FAF8F4] text-[#1F2421] dark:bg-[#111513] dark:text-[#EDF1EE]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-[#E4DFD5] bg-[#FFFFFF] lg:flex dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="border-b border-[#E4DFD5] px-6 py-5 dark:border-[#2C342F]">
          <span className="font-display text-lg font-semibold tracking-tight text-[#1F2421] whitespace-nowrap dark:text-[#EDF1EE]">
            Buku Kerja PAUD
          </span>
          <p className="mt-1 truncate text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            {workspace.profile.schoolName}
          </p>
        </div>

        <nav className="flex-1 space-y-1 p-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#2F6F5E] text-white'
                    : 'text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:bg-[#202622] dark:hover:text-[#EDF1EE]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E4DFD5] p-4 text-xs text-[#5C645E] dark:border-[#2C342F] dark:text-[#A3AFA8]">
          <p className="truncate font-medium text-[#1F2421] dark:text-[#EDF1EE]">
            {workspace.profile.teacherName}
          </p>
          <p className="mt-0.5 truncate">
            {workspace.profile.activeSemester} · {workspace.profile.academicYear}
          </p>
          {status.authRequired && getSupabaseClient(status.supabaseUrl, status.supabaseAnonKey) && (
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-3 inline-flex items-center gap-1.5 font-medium text-[#B91C1C] hover:underline dark:text-[#F87171]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1F2421]/35 dark:bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col border-r border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-center justify-between border-b border-[#E4DFD5] px-5 py-4 dark:border-[#2C342F]">
              <span className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Buku Kerja PAUD
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1 text-[#5C645E] dark:text-[#A3AFA8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-[#2F6F5E] text-white'
                        : 'text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:bg-[#202622] dark:hover:text-[#EDF1EE]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between gap-4 border-b border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3.5 sm:px-8 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#E4DFD5] p-2 text-[#1F2421] lg:hidden dark:border-[#2C342F] dark:text-[#EDF1EE]"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Buku Kerja · {SECTION_TITLES[activeSection]}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderThemeToggleButton()}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {activeSection === 'overview' && (
            <OverviewView
              profile={workspace.profile}
              students={workspace.students}
              attendance={workspace.attendance}
              modules={workspace.modules}
              assessments={workspace.assessments}
              reports={workspace.reports}
              files={workspace.files}
              onNavigate={setActiveSection}
              onQuickObserve={() => setQuickObserveOpen(true)}
            />
          )}

          {activeSection === 'attendance' && (
            <AttendanceView
              students={workspace.students}
              attendance={workspace.attendance}
              onAttendanceSaved={handleAttendanceSaved}
              onGoToDaftarSiswa={() => setActiveSection('students')}
              onNotify={notify}
            />
          )}

          {activeSection === 'students' && (
            <StudentRosterView
              profile={workspace.profile}
              students={workspace.students}
              files={workspace.files}
              onStudentSaved={handleStudentSaved}
              onStudentDeleted={handleStudentDeleted}
              onStudentsImported={handleStudentsBulkImported}
              onStudentsBatchStatus={handleStudentsBatchStatus}
              onStudentsBatchDeleted={handleStudentsBatchDeleted}
              onFileArchived={handleFileUploaded}
              onNotify={notify}
            />
          )}

          {activeSection === 'modules' && (
            <ModulesView
              profile={workspace.profile}
              modules={workspace.modules}
              supabaseConfigured={status.supabaseConfigured}
              moduleDailyStorageMode={workspace.moduleDailyStorageMode}
              onModuleSaved={handleModuleSaved}
              onModuleDeleted={handleModuleDeleted}
              onFileArchived={handleFileUploaded}
              onOpenConnectionSettings={() => setActiveSection('profile')}
              onNotify={notify}
            />
          )}

          {activeSection === 'assessments' && (
            <AssessmentsView
              students={workspace.students}
              modules={workspace.modules}
              assessments={workspace.assessments}
              files={workspace.files}
              activeSemester={workspace.profile.activeSemester}
              onAssessmentSaved={handleAssessmentSaved}
              onAssessmentDeleted={handleAssessmentDeleted}
              onNotify={notify}
            />
          )}

          {activeSection === 'worship' && (
            <WorshipJournalView
              students={workspace.students}
              worshipItems={workspace.worshipItems}
              worshipRecords={workspace.worshipRecords}
              activeSemester={workspace.profile.activeSemester}
              supabaseConfigured={status.supabaseConfigured}
              worshipStorageMode={workspace.worshipStorageMode}
              onItemSaved={handleWorshipItemSaved}
              onItemDeleted={handleWorshipItemDeleted}
              onRecordsSaved={handleWorshipRecordsSaved}
              onNotify={notify}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              profile={workspace.profile}
              students={workspace.students}
              attendance={workspace.attendance}
              assessments={workspace.assessments}
              reports={workspace.reports}
              files={workspace.files}
              worshipItems={workspace.worshipItems}
              worshipRecords={workspace.worshipRecords}
              onReportSaved={handleReportSaved}
              onFileArchived={handleFileUploaded}
              onOpenConnectionSettings={() => setActiveSection('profile')}
              onNotify={notify}
            />
          )}

          {activeSection === 'vault' && (
            <VaultView
              workspace={workspace}
              telegramConfigured={status.telegramConfigured}
              telegramHasSession={Boolean(status.telegramHasSession)}
              telegramChannels={status.telegramChannels ?? []}
              onFileUploaded={handleFileUploaded}
              onFilesUpdated={handleFilesUpdated}
              onFilesSynced={handleFilesSynced}
              onFileDeleted={handleFileDeleted}
              onStatusRefresh={refreshStatus}
              onNotify={notify}
            />
          )}

          {activeSection === 'profile' && (
            <ProfileView
              profile={workspace.profile}
              status={status}
              files={workspace.files}
              onProfileSaved={handleProfileSaved}
              onFileUploaded={handleFileUploaded}
              onStatusRefresh={refreshStatus}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {quickObserveOpen && (
        <QuickObservationModal
          open={quickObserveOpen}
          onClose={() => setQuickObserveOpen(false)}
          students={workspace.students}
          modules={workspace.modules}
          activeSemester={workspace.profile.activeSemester}
          onSaved={handleAssessmentSaved}
          onNotify={notify}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`no-print fixed right-4 bottom-4 z-50 max-w-sm rounded-lg border px-4 py-3 text-xs font-medium shadow-md ${
            toast.isError
              ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] dark:border-red-800/70 dark:bg-red-950/90 dark:text-red-200'
              : 'border-[#BBF7D0] bg-[#FFFFFF] text-[#1F2421] dark:border-emerald-800/70 dark:bg-[#181D1A] dark:text-[#EDF1EE]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
