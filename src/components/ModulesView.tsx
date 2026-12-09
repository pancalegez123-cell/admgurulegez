import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  ChevronLeft,
  Copy,
  Database,
  Download,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  CP_ELEMENTS,
  DPL_DIMENSIONS,
  MODULE_DAILY_FOCUS_OPTIONS,
  MODULE_DAYS,
  getModuleDailyFocusLabel,
  getModuleDailyFocusShortLabel,
  isDailyPlanFilled,
  normalizeDailyPlans,
  type DailyLessonPlan,
  type LessonModule,
  type MediaFileRecord,
  type ModuleDailyFocus,
  type ModuleDayKey,
  type TeacherProfile,
} from '../types/paud';
import { api, triggerBlobDownload } from '../lib/api';
import { AiPickerModal } from './AiPickerModal';
import { DocxPreviewSheet } from './DocxPreviewSheet';

interface ModulesViewProps {
  profile: TeacherProfile;
  modules: LessonModule[];
  supabaseConfigured?: boolean;
  moduleDailyStorageMode?: 'supabase' | 'server_fallback';
  onModuleSaved: (
    mod: LessonModule,
    moduleDailyStorageMode?: 'supabase' | 'server_fallback'
  ) => void;
  onModuleDeleted: (id: string) => void;
  onFileArchived: (file: MediaFileRecord) => void;
  onOpenConnectionSettings?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type ModuleFormState = Omit<LessonModule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

const SUPABASE_MODULE_DAILY_SQL = `alter table public.lesson_modules add column if not exists daily_plans jsonb not null default '[]'::jsonb;`;

function buildQuickFocusTemplate(
  focus: ModuleDailyFocus,
  topicTitle: string,
  dayLabel: string
): Omit<DailyLessonPlan, 'dayKey' | 'dayLabel' | 'focusType'> {
  const topic = topicTitle.trim() || 'topik pekan ini';

  switch (focus) {
    case 'hafalan_doa':
      return {
        activityTitle: `Penguatan Hafalan Surat Pendek & Doa Harian (${topic})`,
        materials: 'Kartu bergambar doa harian, buku cerita adab anak, speaker audio murottal lembut.',
        sparkQuestions: `Doa apa yang kita baca sebelum belajar dan bersyukur atas nikmat Tuhan hari ${dayLabel}?`,
        openingSteps:
          'Duduk melingkar tenang, membaca basmalah bersama, dan mengulang hafalan surat pendek secara klasikal dengan irama ceria.',
        coreUnderstand:
          'Anak menyimak arti singkat doa harian dan adab baik yang berkaitan dengan tema pembelajaran pekan ini.',
        coreApply:
          'Anak berlatih melafalkan doa dan hafalan secara berpasangan atau kelompok kecil dengan pendampingan lembut tanpa paksaan.',
        coreReflect:
          'Anak menyebutkan kapan doa tersebut diamalkan di sekolah maupun di rumah bersama orang tua.',
        closingSteps:
          'Doa penutup kegiatan, tepuk apresiasi bersama, dan pesan pembiasaan baik untuk di rumah.',
        homeHabitNote:
          'Ajak ananda mengulang doa harian yang sudah dilatih saat waktu makan atau sebelum tidur.',
      };
    case 'motorik':
      return {
        activityTitle: `Permainan Motorik & Keseimbangan Bertema ${topic}`,
        materials: 'Simpai/hula hoop, kerucut penanda, tali pita lintasan, bola ringan atau benda main.',
        sparkQuestions: 'Bagaimana menjaga tubuh tetap seimbang dan bergantian dengan tertib saat bermain?',
        openingSteps:
          'Pemanasan peregangan badan, meniru gerakan alam/hewan sesuai topik, dan menyepakati aturan bermain aman.',
        coreUnderstand:
          'Anak mengamati lintasan permainan dan memahami urutan gerakan melompat, berjalan seimbang, atau melempar tangkap.',
        coreApply:
          'Anak melakukan permainan estafet/lintasan rintangan motorik secara bergiliran bersama teman satu kelompok.',
        coreReflect:
          'Anak beristirahat sejenak, mengatur napas, dan menceritakan gerakan mana yang paling seru atau menantang.',
        closingSteps:
          'Pendinginan ringan, minum air putih bersama, dan merapikan kembali peralatan olahraga.',
        homeHabitNote:
          'Latih kemandirian motorik di rumah seperti memakai sepatu sendiri atau berjalan seimbang.',
      };
    case 'eksperimen_sains':
      return {
        activityTitle: `Eksperimen Sains Sederhana: Mengamati ${topic}`,
        materials: 'Wadah bening, kaca pembesar, air, bahan alam/benda uji aman anak, kain lap.',
        sparkQuestions: 'Menurutmu apa yang akan terjadi jika bahan ini kita coba? Mengapa bisa begitu?',
        openingSteps:
          'Pijakan bermain sains: mengajak anak bernapas tenang, mengamati alat di meja, dan berani menebak (hipotesis).',
        coreUnderstand:
          'Anak menyentuh, mencium, atau mengamati sifat benda sebelum percobaan dimulai.',
        coreApply:
          'Anak melakukan percobaan sederhana secara langsung (mencampur, mengapung/tenggelam, atau membandingkan perubahan).',
        coreReflect:
          'Anak membandingkan tebakan awal dengan hasil nyata dan menceritakan temuan uniknya dengan bahasa sendiri.',
        closingSteps:
          'Membersihkan meja eksperimen bersama, mencuci tangan, dan merapikan wadah.',
        homeHabitNote:
          'Dukung rasa ingin tahu anak dengan mengajak mengamati kejadian alam sederhana di sekitar rumah.',
      };
    case 'pembiasaan':
      return {
        activityTitle: `Pembiasaan Karakter Baik di Sekolah & Rumah (${topic})`,
        materials: 'Poster rutinitas harian, lap meja, sapu mini, kartu adab antre & berbagi.',
        sparkQuestions: 'Bagaimana cara kita menjaga kelas tetap rapi dan saling menolong teman hari ini?',
        openingSteps:
          'Lingkar pagi membahas kebiasaan baik (mengucap salam, tolong, maaf, terima kasih) dan cek kesiapan diri.',
        coreUnderstand:
          'Anak bermain peran singkat mengenai sikap antre, merapikan mainan, dan menjaga kebersihan diri.',
        coreApply:
          'Praktik nyata piket ceria bersama teman: merapikan sudut baca/sentra, menaruh tas dan botol minum di tempatnya.',
        coreReflect:
          'Anak berbagi pengalaman perbuatan baik yang dilakukan hari ini untuk diri sendiri dan teman.',
        closingSteps:
          'Apresiasi bintang sikap baik (secara lisan), doa pulang, dan salam tertib.',
        homeHabitNote:
          'Teruskan pembiasaan merapikan mainan sendiri dan mengucap terima kasih kepada keluarga di rumah.',
      };
    case 'kreativitas':
      return {
        activityTitle: `Karya Seni & Kreasi Loose Parts: ${topic}`,
        materials: 'Bahan alam/daur ulang (loose parts), kertas gambar, lem aman anak, krayon/cat air.',
        sparkQuestions: 'Karya apa yang ingin kamu ciptakan dari bahan-bahan ini? Bagian mana yang ingin dibuat lebih dulu?',
        openingSteps:
          'Mengamati contoh ide karya tanpa membatasi kreativitas, lalu memilih media berkarya yang disukai.',
        coreUnderstand:
          'Anak mengeksplorasi warna, bentuk, dan kombinasi bahan untuk merancang idenya.',
        coreApply:
          'Anak menyusun, menempel, menggambar, atau merakit karya sesuai imajinasi masing-masing secara mandiri/berkelompok.',
        coreReflect:
          'Galeri mini kelas: anak memamerkan karyanya dan menceritakan ide di balik hasil buatannya.',
        closingSteps:
          'Menyimpan karya di rak hasil karya, membersihkan sisa bahan, dan berdoa.',
        homeHabitNote:
          'Berikan ruang anak menceritakan karya yang dibuat di sekolah saat tiba di rumah.',
      };
    case 'topik_utama':
    default:
      return {
        activityTitle: `Eksplorasi Inti Topik: ${topic}`,
        materials: 'Buku cerita pemantik, kartu gambar topik, bahan main sentra/balok/loose parts.',
        sparkQuestions: `Apa yang sudah kamu ketahui tentang ${topic}? Hal baru apa yang ingin kita cari tahu bersama?`,
        openingSteps:
          'Berkesadaran (Mindful): Duduk melingkar nyaman, membaca buku/gambar pemantik, dan menyepakati aturan main.',
        coreUnderstand:
          'Anak mengamati konsep utama topik melalui benda nyata, gambar, atau cerita interaktif.',
        coreApply:
          'Anak bermain peran atau membangun proyek kelompok di sentra main sesuai minatnya.',
        coreReflect:
          'Anak menceritakan kembali penemuan dan perasaannya selama bermain bersama teman.',
        closingSteps:
          'Membereskan alat main sesuai tempatnya, refleksi singkat, dan doa penutup.',
        homeHabitNote:
          'Ajak anak berbincang singkat mengenai hal baru yang dipelajari hari ini.',
      };
  }
}

function createEmptyModule(): ModuleFormState {
  return {
    title: '',
    subtopic: '',
    ageGroup: '5-6 Tahun',
    weekLabel: 'Pekan 8',
    dateRange: '',
    dplDimensions: ['Kreativitas', 'Kolaborasi'],
    cpElements: [CP_ELEMENTS[2]],
    learningObjectives: ['', '', ''],
    pedagogyModel: 'Bermain Berbasis Proyek & Loose Parts',
    materials: '',
    sparkQuestions: '',
    openingSteps: '',
    coreUnderstand: '',
    coreApply: '',
    coreReflect: '',
    closingSteps: '',
    assessmentPlan: '',
    dailyPlans: normalizeDailyPlans([]),
  };
}

export function ModulesView({
  profile: _profile,
  modules,
  supabaseConfigured = false,
  moduleDailyStorageMode = 'supabase',
  onModuleSaved,
  onModuleDeleted,
  onFileArchived,
  onOpenConnectionSettings,
  onNotify,
}: ModulesViewProps) {
  const [mode, setMode] = useState<'list' | 'edit' | 'print'>('list');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [form, setForm] = useState<ModuleFormState>(createEmptyModule());
  const [activeDayKey, setActiveDayKey] = useState<ModuleDayKey>('senin');
  const [copySourceDay, setCopySourceDay] = useState<ModuleDayKey | ''>('');
  const [saving, setSaving] = useState(false);

  // AI Draft state
  const [aiTopic, setAiTopic] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const activeDayPlan = useMemo(
    () =>
      form.dailyPlans.find((d) => d.dayKey === activeDayKey) ??
      form.dailyPlans[0] ??
      normalizeDailyPlans([])[0],
    [form.dailyPlans, activeDayKey]
  );

  const filledDaysCount = useMemo(
    () => form.dailyPlans.filter((d) => isDailyPlanFilled(d)).length,
    [form.dailyPlans]
  );

  const updateActiveDayField = <K extends keyof DailyLessonPlan>(
    field: K,
    value: DailyLessonPlan[K]
  ) => {
    setForm((prev) => ({
      ...prev,
      dailyPlans: prev.dailyPlans.map((plan) =>
        plan.dayKey === activeDayKey ? { ...plan, [field]: value } : plan
      ),
    }));
  };

  const handleApplyQuickFocusTemplate = () => {
    const template = buildQuickFocusTemplate(
      activeDayPlan.focusType,
      form.title,
      activeDayPlan.dayLabel
    );
    setForm((prev) => ({
      ...prev,
      dailyPlans: prev.dailyPlans.map((plan) =>
        plan.dayKey === activeDayKey ? { ...plan, ...template } : plan
      ),
    }));
    onNotify(
      `Kerangka "${getModuleDailyFocusLabel(activeDayPlan.focusType)}" diterapkan untuk hari ${activeDayPlan.dayLabel}.`
    );
  };

  const handleCopyFromDay = (sourceKey: ModuleDayKey) => {
    const source = form.dailyPlans.find((d) => d.dayKey === sourceKey);
    if (!source || sourceKey === activeDayKey) return;
    setForm((prev) => ({
      ...prev,
      dailyPlans: prev.dailyPlans.map((plan) =>
        plan.dayKey === activeDayKey
          ? {
              ...plan,
              focusType: source.focusType,
              activityTitle: source.activityTitle,
              materials: source.materials,
              sparkQuestions: source.sparkQuestions,
              openingSteps: source.openingSteps,
              coreUnderstand: source.coreUnderstand,
              coreApply: source.coreApply,
              coreReflect: source.coreReflect,
              closingSteps: source.closingSteps,
              homeHabitNote: source.homeHabitNote,
            }
          : plan
      ),
    }));
    setCopySourceDay('');
    onNotify(`Isi hari ${source.dayLabel} disalin ke hari ${activeDayPlan.dayLabel}.`);
  };

  const openNew = () => {
    setEditingId(undefined);
    setForm(createEmptyModule());
    setActiveDayKey('senin');
    setCopySourceDay('');
    setAiTopic('');
    setMode('edit');
  };

  const buildFormFromModule = (mod: LessonModule): ModuleFormState => ({
    title: mod.title,
    subtopic: mod.subtopic,
    ageGroup: mod.ageGroup,
    weekLabel: mod.weekLabel,
    dateRange: mod.dateRange,
    dplDimensions: [...mod.dplDimensions],
    cpElements: [...mod.cpElements],
    learningObjectives: mod.learningObjectives.length > 0 ? [...mod.learningObjectives] : [''],
    pedagogyModel: mod.pedagogyModel,
    materials: mod.materials,
    sparkQuestions: mod.sparkQuestions,
    openingSteps: mod.openingSteps,
    coreUnderstand: mod.coreUnderstand,
    coreApply: mod.coreApply,
    coreReflect: mod.coreReflect,
    closingSteps: mod.closingSteps,
    assessmentPlan: mod.assessmentPlan,
    dailyPlans: normalizeDailyPlans(mod.dailyPlans, mod),
  });

  const openEdit = (mod: LessonModule) => {
    setEditingId(mod.id);
    setForm(buildFormFromModule(mod));
    setActiveDayKey('senin');
    setCopySourceDay('');
    setMode('edit');
  };

  const openPrint = (mod: LessonModule) => {
    setEditingId(mod.id);
    setForm(buildFormFromModule(mod));
    setMode('print');
  };

  const toggleItem = (field: 'dplDimensions' | 'cpElements', value: string) => {
    setForm((prev) => {
      const exists = prev[field].includes(value);
      return {
        ...prev,
        [field]: exists ? prev[field].filter((x) => x !== value) : [...prev[field], value],
      };
    });
  };

  const [aiPickerOpen, setAiPickerOpen] = useState(false);

  const handleOpenAiPicker = () => {
    const promptTopic = aiTopic.trim() || form.title.trim();
    if (!promptTopic) {
      onNotify('Masukkan ide topik terlebih dahulu untuk Asisten AI.', true);
      return;
    }
    setAiPickerOpen(true);
  };

  const handleGenerateAi = async (preferredAiEntryId: string) => {
    const promptTopic = aiTopic.trim() || form.title.trim();
    if (!promptTopic) {
      onNotify('Masukkan ide topik terlebih dahulu untuk Asisten AI.', true);
      return;
    }

    setAiPickerOpen(false);
    setGeneratingAi(true);
    try {
      const draft = await api.generateModulAi({
        topic: promptTopic,
        ageGroup: form.ageGroup,
        weekLabel: form.weekLabel,
        pedagogyModel: form.pedagogyModel,
        selectedDpl: form.dplDimensions,
        preferredAiEntryId,
      });

      const normalizedDaily = normalizeDailyPlans(draft.dailyPlans, draft);

      setForm((prev) => ({
        ...prev,
        title: draft.title || prev.title,
        subtopic: draft.subtopic || prev.subtopic,
        pedagogyModel: draft.pedagogyModel || prev.pedagogyModel,
        dplDimensions:
          Array.isArray(draft.dplDimensions) && draft.dplDimensions.length > 0
            ? draft.dplDimensions
            : prev.dplDimensions,
        cpElements:
          Array.isArray(draft.cpElements) && draft.cpElements.length > 0
            ? draft.cpElements
            : prev.cpElements,
        learningObjectives:
          Array.isArray(draft.learningObjectives) && draft.learningObjectives.length > 0
            ? draft.learningObjectives
            : prev.learningObjectives,
        materials: draft.materials || prev.materials,
        sparkQuestions: draft.sparkQuestions || prev.sparkQuestions,
        openingSteps: draft.openingSteps || prev.openingSteps,
        coreUnderstand: draft.coreUnderstand || prev.coreUnderstand,
        coreApply: draft.coreApply || prev.coreApply,
        coreReflect: draft.coreReflect || prev.coreReflect,
        closingSteps: draft.closingSteps || prev.closingSteps,
        assessmentPlan: draft.assessmentPlan || prev.assessmentPlan,
        dailyPlans: normalizedDaily,
      }));
      setActiveDayKey('senin');
      const viaNote = draft.aiMeta
        ? ` (${draft.aiMeta.label} · ${draft.aiMeta.model}${
            draft.aiMeta.failoverUsed ? ', pindah otomatis' : ''
          })`
        : '';
      onNotify(
        `Draf Modul Ajar 5 hari (Senin–Kamis & Sabtu) berhasil disusun Asisten AI${viaNote}. Silakan tinjau tiap tab hari.`
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menyusun draf dengan Asisten AI.',
        true
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      onNotify('Judul topik Modul Ajar wajib diisi.', true);
      return;
    }
    setSaving(true);
    try {
      const cleanedObjectives = form.learningObjectives.map((s) => s.trim()).filter(Boolean);
      const normalizedDaily = normalizeDailyPlans(form.dailyPlans, form);
      const firstDay = normalizedDaily.find((d) => isDailyPlanFilled(d)) ?? normalizedDaily[0];

      const { module: saved, moduleDailyStorageMode: returnedMode } = await api.saveModule({
        id: editingId,
        ...form,
        title: form.title.trim(),
        learningObjectives: cleanedObjectives,
        materials: form.materials.trim() || firstDay?.materials || '',
        sparkQuestions: form.sparkQuestions.trim() || firstDay?.sparkQuestions || '',
        openingSteps: form.openingSteps.trim() || firstDay?.openingSteps || '',
        coreUnderstand: form.coreUnderstand.trim() || firstDay?.coreUnderstand || '',
        coreApply: form.coreApply.trim() || firstDay?.coreApply || '',
        coreReflect: form.coreReflect.trim() || firstDay?.coreReflect || '',
        closingSteps: form.closingSteps.trim() || firstDay?.closingSteps || '',
        dailyPlans: normalizedDaily,
      });
      onModuleSaved(saved, returnedMode);
      setEditingId(saved.id);
      onNotify('Modul Ajar 5 hari berhasil disimpan.');
      setMode('list');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan Modul Ajar.', true);
    } finally {
      setSaving(false);
    }
  };

  const loadDocxPreview = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const { blob } = await api.exportModulDocx({
        moduleId: editingId,
        moduleDraft: form,
      });
      setPreviewBlob(blob);
    } catch (error) {
      setPreviewBlob(null);
      setPreviewError(
        error instanceof Error ? error.message : 'Gagal membuat pratinjau Modul Ajar DOCX.'
      );
    } finally {
      setPreviewLoading(false);
    }
  }, [editingId, form]);

  useEffect(() => {
    if (mode === 'print') {
      loadDocxPreview();
    }
  }, [mode, loadDocxPreview]);

  const handleDownloadDocx = async () => {
    setExportingDocx(true);
    try {
      const { blob, fileName } = await api.exportModulDocx({
        moduleId: editingId,
        moduleDraft: form,
      });
      triggerBlobDownload(blob, fileName);
      onNotify(`Modul Ajar DOCX "${form.title || 'PAUD'}" berhasil diunduh.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengekspor Modul Ajar DOCX.', true);
    } finally {
      setExportingDocx(false);
    }
  };

  const handleArchiveModule = async () => {
    setArchiving(true);
    try {
      const { file } = await api.archiveModulDocx({
        moduleId: editingId,
        moduleDraft: form,
      });
      onFileArchived(file);
      onNotify(
        file.storageProvider === 'telegram'
          ? `Modul Ajar DOCX langsung dikirim ke channel Telegram "${file.telegramChannelLabel || 'Arsip'}".`
          : 'Modul Ajar DOCX disimpan di antrean lokal (otomatis dikirim saat Telegram terhubung).'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengarsipkan Modul Ajar.', true);
    } finally {
      setArchiving(false);
    }
  };

  const handleDelete = async (mod: LessonModule) => {
    try {
      await api.deleteModule(mod.id);
      onModuleDeleted(mod.id);
      onNotify(`Modul "${mod.title}" dihapus.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menghapus modul.', true);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_MODULE_DAILY_SQL);
      onNotify('Skrip SQL kolom 5 hari berhasil disalin.');
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan salin teks SQL secara manual.', true);
    }
  };

  if (mode === 'print') {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMode('list')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Kembali ke Daftar</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadDocx}
              disabled={exportingDocx}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <Download className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>{exportingDocx ? 'Menyiapkan DOCX...' : 'Unduh DOCX'}</span>
            </button>
            <button
              type="button"
              onClick={handleArchiveModule}
              disabled={archiving}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <Archive className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>{archiving ? 'Mengarsipkan...' : 'Arsipkan ke Telegram'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={previewLoading || Boolean(previewError)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak / Simpan PDF</span>
            </button>
          </div>
        </div>

        <DocxPreviewSheet
          docxBlob={previewBlob}
          loading={previewLoading}
          error={previewError}
        />
      </div>
    );
  }

  if (mode === 'edit') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMode('list')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Kembali ke Daftar Modul</span>
          </button>

          {editingId && (
            <button
              type="button"
              onClick={() => setMode('print')}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <Printer className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Pratinjau Cetak</span>
            </button>
          )}
        </div>

        {/* AI Draft Generator Strip */}
        <section className="rounded-xl border border-[#E4DFD5] bg-[#F2EFE9] p-5 dark:border-[#2C342F] dark:bg-[#202622]">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex-1">
              <label className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                <Sparkles className="h-4 w-4 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>Asisten AI Penyusun Modul Ajar 5 Hari (Senin–Kamis &amp; Sabtu)</span>
              </label>
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Tulis ide topik mingguan, misalnya: Mengenal Hujan & Siklus Air untuk Usia 5-6 Tahun"
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
              />
            </div>
            <button
              type="button"
              onClick={handleOpenAiPicker}
              disabled={generatingAi}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2F6F5E] px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-[#25594B] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>{generatingAi ? 'Menyusun 5 Hari...' : 'Susun Draf 5 Hari dengan AI'}</span>
            </button>
          </div>
          <p className="mt-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Asisten AI langsung mengisi identitas pekan serta variasi rencana harian penuh (Senin, Selasa, Rabu, Kamis &amp; Sabtu) termasuk selingan hafalan/doa, motorik, eksperimen sains, kreativitas, dan pembiasaan.
          </p>
        </section>

        <AiPickerModal
          open={aiPickerOpen}
          title="Pilih Penyedia & Kunci AI — Modul Ajar"
          subtitle="Pilih Otomatis (Auto-Failover) agar sistem pindah penyedia bila trafik penuh, atau pilih kunci API spesifik."
          confirmLabel="Buat Modul Ajar"
          onClose={() => setAiPickerOpen(false)}
          onConfirm={(entryId) => void handleGenerateAi(entryId)}
          onOpenConnectionSettings={onOpenConnectionSettings}
        />

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]"
        >
          {/* Identitas Pekan */}
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Judul Topik Pembelajaran (Mingguan)
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">Subtopik</label>
                <input
                  type="text"
                  value={form.subtopic}
                  onChange={(e) => setForm({ ...form, subtopic: e.target.value })}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Kelompok Usia
                </label>
                <select
                  value={form.ageGroup}
                  onChange={(e) => setForm({ ...form, ageGroup: e.target.value })}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                >
                  <option value="2-3 Tahun">2-3 Tahun</option>
                  <option value="3-4 Tahun">3-4 Tahun</option>
                  <option value="4-5 Tahun">4-5 Tahun</option>
                  <option value="5-6 Tahun">5-6 Tahun</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">Pekan</label>
                <input
                  type="text"
                  value={form.weekLabel}
                  onChange={(e) => setForm({ ...form, weekLabel: e.target.value })}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Rentang Tanggal
                </label>
                <input
                  type="text"
                  value={form.dateRange}
                  onChange={(e) => setForm({ ...form, dateRange: e.target.value })}
                  placeholder="10 - 15 Nov 2026"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Praktik Pedagogis
                </label>
                <input
                  type="text"
                  value={form.pedagogyModel}
                  onChange={(e) => setForm({ ...form, pedagogyModel: e.target.value })}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>
            </div>
          </div>

          {/* DPL & CP */}
          <div className="grid gap-5 border-t border-[#E4DFD5] pt-5 dark:border-[#2C342F] lg:grid-cols-2">
            <div>
              <label className="mb-2 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                8 Dimensi Profil Lulusan (DPL)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {DPL_DIMENSIONS.map((dim) => {
                  const active = form.dplDimensions.includes(dim);
                  return (
                    <button
                      key={dim}
                      type="button"
                      onClick={() => toggleItem('dplDimensions', dim)}
                      className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#2F6F5E] bg-[#2F6F5E]/10 text-[#2F6F5E] dark:border-[#57B89E] dark:bg-[#57B89E]/15 dark:text-[#57B89E]'
                          : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]'
                      }`}
                    >
                      {dim}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Elemen Capaian Pembelajaran (CP) Fase Fondasi
              </label>
              <div className="space-y-1.5">
                {CP_ELEMENTS.map((cp) => {
                  const active = form.cpElements.includes(cp);
                  return (
                    <button
                      key={cp}
                      type="button"
                      onClick={() => toggleItem('cpElements', cp)}
                      className={`block w-full rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#2F6F5E] bg-[#2F6F5E]/10 text-[#2F6F5E] dark:border-[#57B89E] dark:bg-[#57B89E]/15 dark:text-[#57B89E]'
                          : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]'
                      }`}
                    >
                      {cp}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tujuan Pembelajaran & Rencana Asesmen */}
          <div className="grid gap-5 border-t border-[#E4DFD5] pt-5 dark:border-[#2C342F] lg:grid-cols-2">
            <div>
              <label className="mb-2 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Tujuan Pembelajaran Mingguan (Satu baris per indikator)
              </label>
              <div className="space-y-2">
                {form.learningObjectives.map((obj, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      value={obj}
                      onChange={(e) => {
                        const next = [...form.learningObjectives];
                        next[idx] = e.target.value;
                        setForm({ ...form, learningObjectives: next });
                      }}
                      placeholder={`Tujuan Pembelajaran ${idx + 1}...`}
                      className="flex-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                    {form.learningObjectives.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            learningObjectives: form.learningObjectives.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded-lg border border-[#E4DFD5] px-2.5 text-xs text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, learningObjectives: [...form.learningObjectives, ''] })
                  }
                  className="text-xs font-medium text-[#2F6F5E] hover:underline dark:text-[#57B89E]"
                >
                  + Tambah Tujuan Pembelajaran
                </button>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Rencana Asesmen Autentik (Mingguan)
              </label>
              <textarea
                rows={4}
                value={form.assessmentPlan}
                onChange={(e) => setForm({ ...form, assessmentPlan: e.target.value })}
                placeholder="Misalnya: Catatan anekdot, ceklis capaian, dokumentasi foto berseri dan hasil karya anak..."
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
              />
            </div>
          </div>

          {/* 5-Day Interactive Schedule: Senin - Kamis & Sabtu */}
          <div className="space-y-5 border-t border-[#E4DFD5] pt-6 dark:border-[#2C342F]">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  Jadwal Pembelajaran Harian (5 Hari: Senin–Kamis &amp; Sabtu)
                </h3>
                <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  Atur kegiatan tiap hari beserta variasi selingan hafalan &amp; doa, motorik, eksperimen sains, kreativitas, atau pembiasaan sekolah dan rumah.
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#2F6F5E] dark:text-[#57B89E]">
                {filledDaysCount} / 5 hari terisi
              </span>
            </div>

            {/* Day Tabs */}
            <div
              role="tablist"
              aria-label="Pilih hari pembelajaran dalam sepekan"
              className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F2EFE9] p-1.5 dark:bg-[#202622] sm:grid-cols-5"
            >
              {form.dailyPlans.map((day) => {
                const isActive = day.dayKey === activeDayKey;
                const filled = isDailyPlanFilled(day);
                return (
                  <button
                    key={day.dayKey}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveDayKey(day.dayKey)}
                    className={`flex flex-col items-start rounded-md px-3 py-2 text-left transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#2F6F5E] text-white'
                        : 'text-[#1F2421] hover:bg-[#FFFFFF] dark:text-[#EDF1EE] dark:hover:bg-[#181D1A]'
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold">
                      <span>{day.dayLabel}</span>
                      {filled ? (
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-white' : 'text-[#2F6F5E] dark:text-[#57B89E]'
                          }`}
                        />
                      ) : (
                        <span
                          className={`text-[11px] font-normal ${
                            isActive ? 'text-white/80' : 'text-[#5C645E] dark:text-[#A3AFA8]'
                          }`}
                        >
                          Kosong
                        </span>
                      )}
                    </span>
                    <span
                      className={`mt-0.5 truncate w-full text-[11px] ${
                        isActive ? 'text-white/85' : 'text-[#5C645E] dark:text-[#A3AFA8]'
                      }`}
                    >
                      {getModuleDailyFocusShortLabel(day.focusType)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Day Editor */}
            <div className="space-y-4 rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] p-5 dark:border-[#2C342F] dark:bg-[#202622]">
              <div className="flex flex-col justify-between gap-3 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F] lg:flex-row lg:items-center">
                <div>
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    Rencana Kegiatan Hari {activeDayPlan.dayLabel}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    {
                      MODULE_DAILY_FOCUS_OPTIONS.find((o) => o.value === activeDayPlan.focusType)
                        ?.description
                    }
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={copySourceDay}
                    onChange={(e) => {
                      const val = e.target.value as ModuleDayKey | '';
                      if (val) handleCopyFromDay(val);
                    }}
                    aria-label="Salin rencana dari hari lain"
                    className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  >
                    <option value="">Salin dari hari lain...</option>
                    {MODULE_DAYS.filter((d) => d.key !== activeDayKey).map((d) => (
                      <option key={d.key} value={d.key}>
                        Salin dari {d.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleApplyQuickFocusTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                    <span>Isi Templat Selingan</span>
                  </button>
                </div>
              </div>

              {/* Flexible Daily Focus Selector */}
              <div>
                <label className="mb-2 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Fokus Kegiatan / Selingan Hari {activeDayPlan.dayLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MODULE_DAILY_FOCUS_OPTIONS.map((opt) => {
                    const selected = activeDayPlan.focusType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateActiveDayField('focusType', opt.value)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                          selected
                            ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white'
                            : 'border-[#E4DFD5] bg-[#FFFFFF] text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Judul Aktivitas Hari {activeDayPlan.dayLabel}
                </label>
                <input
                  type="text"
                  value={activeDayPlan.activityTitle}
                  onChange={(e) => updateActiveDayField('activityTitle', e.target.value)}
                  placeholder={`Contoh: Kegiatan ${getModuleDailyFocusShortLabel(activeDayPlan.focusType)} hari ${activeDayPlan.dayLabel}...`}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Alat &amp; Bahan Main (Loose Parts / Media)
                  </label>
                  <textarea
                    rows={2}
                    value={activeDayPlan.materials}
                    onChange={(e) => updateActiveDayField('materials', e.target.value)}
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Pertanyaan Pemantik Hari {activeDayPlan.dayLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={activeDayPlan.sparkQuestions}
                    onChange={(e) => updateActiveDayField('sparkQuestions', e.target.value)}
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Kegiatan Awal — Berkesadaran (Mindful) &amp; Pijakan
                </label>
                <textarea
                  rows={2}
                  value={activeDayPlan.openingSteps}
                  onChange={(e) => updateActiveDayField('openingSteps', e.target.value)}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#2F6F5E] dark:text-[#57B89E]">
                    Inti 1 — Memahami
                  </label>
                  <textarea
                    rows={4}
                    value={activeDayPlan.coreUnderstand}
                    onChange={(e) => updateActiveDayField('coreUnderstand', e.target.value)}
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#2F6F5E] dark:text-[#57B89E]">
                    Inti 2 — Mengaplikasi
                  </label>
                  <textarea
                    rows={4}
                    value={activeDayPlan.coreApply}
                    onChange={(e) => updateActiveDayField('coreApply', e.target.value)}
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#2F6F5E] dark:text-[#57B89E]">
                    Inti 3 — Merefleksi
                  </label>
                  <textarea
                    rows={4}
                    value={activeDayPlan.coreReflect}
                    onChange={(e) => updateActiveDayField('coreReflect', e.target.value)}
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Kegiatan Penutup
                  </label>
                  <textarea
                    rows={2}
                    value={activeDayPlan.closingSteps}
                    onChange={(e) => updateActiveDayField('closingSteps', e.target.value)}
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Pembiasaan di Sekolah &amp; Rumah (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={activeDayPlan.homeHabitNote}
                    onChange={(e) => updateActiveDayField('homeHabitNote', e.target.value)}
                    placeholder="Contoh: Minta anak membiasakan doa sebelum makan atau merapikan mainan di rumah."
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                  />
                </div>
              </div>
            </div>

            {/* Quick 5-day Summary Strip inside Form */}
            <div className="divide-y divide-[#E4DFD5] rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#181D1A]">
              {form.dailyPlans.map((day) => {
                const filled = isDailyPlanFilled(day);
                const isActive = day.dayKey === activeDayKey;
                return (
                  <button
                    key={day.dayKey}
                    type="button"
                    onClick={() => setActiveDayKey(day.dayKey)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-[#F2EFE9] dark:bg-[#202622]'
                        : 'hover:bg-[#FAF8F4] dark:hover:bg-[#202622]/70'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-14 shrink-0 font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                        {day.dayLabel}
                      </span>
                      <span className="shrink-0 font-medium text-[#2F6F5E] dark:text-[#57B89E]">
                        {getModuleDailyFocusShortLabel(day.focusType)}
                      </span>
                      <span className="text-[#5C645E] dark:text-[#A3AFA8]" aria-hidden="true">
                        ·
                      </span>
                      <span className="truncate text-[#5C645E] dark:text-[#A3AFA8]">
                        {day.activityTitle.trim() || 'Belum diisi — klik untuk melengkapi'}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[11px] ${
                        filled
                          ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                          : 'text-[#C97A2B] dark:text-[#E89D4F]'
                      }`}
                    >
                      {filled ? 'Lengkap' : 'Belum'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="rounded-lg border border-[#E4DFD5] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#2F6F5E] px-5 py-2 text-sm font-medium text-white hover:bg-[#25594B] disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Modul Ajar (5 Hari)'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Daftar Modul Ajar / RPPH Mingguan (5 Hari)
          </h2>
          <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Jadwal penuh Senin, Selasa, Rabu, Kamis &amp; Sabtu terintegrasi 8 Dimensi Profil Lulusan dan Pembelajaran Mendalam
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
        >
          <Plus className="h-4 w-4" />
          <span>Buat Modul Ajar Baru</span>
        </button>
      </div>

      {supabaseConfigured && moduleDailyStorageMode === 'server_fallback' && (
        <div className="rounded-xl border border-[#C97A2B]/40 bg-[#FFF8EB] p-4 dark:border-amber-700/60 dark:bg-amber-950/40">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#C97A2B] dark:text-amber-400" />
              <div>
                <p className="text-xs font-semibold text-[#1F2421] dark:text-amber-200">
                  Jadwal 5 Hari Tersimpan di Cadangan Server Otomatis
                </p>
                <p className="mt-0.5 text-xs text-[#5C645E] dark:text-amber-200/85">
                  Agar rincian Senin–Kamis &amp; Sabtu juga tersimpan langsung di tabel Supabase Anda, jalankan 1 baris SQL berikut di Supabase SQL Editor:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <Copy className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Salin SQL Kolom</span>
            </button>
          </div>
          <pre className="mt-2.5 overflow-x-auto rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] p-2.5 font-mono text-[11px] text-[#1F2421] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]">
            {SUPABASE_MODULE_DAILY_SQL}
          </pre>
        </div>
      )}

      {modules.length === 0 ? (
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-12 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
          <BookOpen className="mx-auto h-8 w-8 text-[#2F6F5E] dark:text-[#57B89E]" />
          <p className="mt-3 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">Belum ada Modul Ajar tersimpan</p>
          <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Susun Modul Ajar 5 hari pertama Anda atau gunakan Asisten AI untuk membuat draf otomatis.
          </p>
          <button
            type="button"
            onClick={openNew}
            className="mt-4 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white hover:bg-[#25594B]"
          >
            Buat Modul Ajar Pertama
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#E4DFD5] rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#181D1A]">
          {modules.map((mod) => {
            const daily = normalizeDailyPlans(mod.dailyPlans, mod);
            const filledCount = daily.filter((d) => isDailyPlanFilled(d)).length;
            return (
              <div
                key={mod.id}
                className="flex flex-col justify-between gap-4 p-6 lg:flex-row lg:items-start"
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="font-mono text-xs tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                    {mod.weekLabel} · {mod.dateRange || 'Jadwal fleksibel'} · Usia {mod.ageGroup} ·{' '}
                    {mod.pedagogyModel} · {filledCount}/5 hari terisi
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">{mod.title}</h3>
                  {mod.subtopic && <p className="text-sm text-[#5C645E] dark:text-[#A3AFA8]">{mod.subtopic}</p>}

                  {/* Clean 5-day schedule breakdown */}
                  <div className="mt-2 divide-y divide-[#E4DFD5] rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#202622]">
                    {daily.map((day) => (
                      <div
                        key={day.dayKey}
                        className="flex flex-col gap-0.5 px-3 py-1.5 text-xs sm:flex-row sm:items-center sm:gap-3"
                      >
                        <span className="w-14 shrink-0 font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                          {day.dayLabel}
                        </span>
                        <span className="w-28 shrink-0 font-medium text-[#2F6F5E] dark:text-[#57B89E]">
                          {getModuleDailyFocusShortLabel(day.focusType)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[#5C645E] dark:text-[#A3AFA8]">
                          {day.activityTitle.trim() || 'Belum diisi'}
                        </span>
                      </div>
                    ))}
                  </div>

                  <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">DPL:</span>{' '}
                    {mod.dplDimensions.join(' · ')}
                  </p>
                  <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">CP:</span>{' '}
                    {mod.cpElements.join(' · ')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openPrint(mod)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                    <span>Pratinjau &amp; Arsip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(mod)}
                    className="rounded-lg bg-[#2F6F5E] px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
                  >
                    Sunting
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(mod)}
                    className="rounded-lg p-1.5 text-[#5C645E] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#A3AFA8] dark:hover:bg-red-950/60 dark:hover:text-[#F87171]"
                    aria-label={`Hapus ${mod.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
