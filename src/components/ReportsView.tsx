import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookCheck,
  BookOpenText,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  CornerDownLeft,
  Download,
  FileArchive,
  FileEdit,
  ImagePlus,
  ListChecks,
  Printer,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  AssessmentEntry,
  AttendanceRecord,
  ChecklistDevelopmentLevel,
  MediaFileRecord,
  SemesterReport,
  Student,
  TeacherProfile,
  WorshipItem,
  WorshipRecord,
} from '../types/paud';
import { api, triggerBlobDownload } from '../lib/api';
import {
  CHECKLIST_LEVEL_OPTIONS,
  CP_2025_SLOT_META,
  composeChecklistNarrative,
  deriveChecklistIdsFromLevels,
  getIndicatorsBySlot,
  normalizeChecklistLevels,
  type ReportChecklistSlot,
} from '../data/cpPaud2025Checklist';
import {
  NARRATIVE_TEMPLATE_TONES,
  REPORT_NARRATIVE_SLOT_LABELS,
  REPORT_NARRATIVE_TEMPLATES,
  fillNarrativeTemplate,
  type NarrativeTemplateTone,
  type ReportNarrativeSlot,
} from '../data/reportNarrativeTemplates';
import { AiPickerModal } from './AiPickerModal';
import { DocxPreviewSheet } from './DocxPreviewSheet';
import { MediaThumbnail } from './MediaThumbnail';

interface ReportsViewProps {
  profile: TeacherProfile;
  students: Student[];
  attendance: AttendanceRecord[];
  assessments: AssessmentEntry[];
  reports: SemesterReport[];
  files?: MediaFileRecord[];
  worshipItems: WorshipItem[];
  worshipRecords: WorshipRecord[];
  onReportSaved: (report: SemesterReport) => void;
  onFileArchived: (file: MediaFileRecord) => void;
  onOpenConnectionSettings?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type ReportPhotoSlot = 'agama' | 'jatiDiri' | 'steam' | 'p5';
type RaporTemplateVariant = 'rapor' | 'rapor_pm';

const SLOT_LABELS: Record<ReportPhotoSlot, string> = {
  agama: 'Nilai Agama & Budi Pekerti',
  jatiDiri: 'Jati Diri',
  steam: 'Literasi & STEAM',
  p5: 'Projek / Kokurikuler',
};

const SLOT_TOKENS: Record<ReportPhotoSlot, string> = {
  agama: '{{foto_agama}}',
  jatiDiri: '{{foto_jati_diri}}',
  steam: '{{foto_literasi_steam}}',
  p5: '{{foto_p5}}',
};

function initSlotIds(list?: string[], single?: string | null): string[] {
  const raw = Array.isArray(list) && list.length > 0 ? list : single ? [single] : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of raw) {
    const clean = typeof id === 'string' ? id.trim() : '';
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 3) break;
  }
  return out;
}

export function ReportsView({
  profile,
  students,
  attendance,
  assessments,
  reports,
  files = [],
  worshipItems,
  worshipRecords,
  onReportSaved,
  onFileArchived,
  onOpenConnectionSettings,
  onNotify,
}: ReportsViewProps) {
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id || '');
  const [templateVariant, setTemplateVariant] = useState<RaporTemplateVariant>('rapor');
  const [printMode, setPrintMode] = useState(false);

  const [heightCm, setHeightCm] = useState('');
  const [heightNote, setHeightNote] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [weightNote, setWeightNote] = useState('');
  const [narrativeAgama, setNarrativeAgama] = useState('');
  const [narrativeJatiDiri, setNarrativeJatiDiri] = useState('');
  const [narrativeLiterasiSteam, setNarrativeLiterasiSteam] = useState('');
  const [narrativeP5, setNarrativeP5] = useState('');
  const [reflectionParents, setReflectionParents] = useState('');

  const [photoSlots, setPhotoSlots] = useState<Record<ReportPhotoSlot, string[]>>({
    agama: [],
    jatiDiri: [],
    steam: [],
    p5: [],
  });
  const [cpChecklistLevels, setCpChecklistLevels] = useState<
    Record<string, ChecklistDevelopmentLevel>
  >({});
  const cpChecklistIds = useMemo(
    () => deriveChecklistIdsFromLevels(cpChecklistLevels),
    [cpChecklistLevels]
  );
  const [expandedChecklists, setExpandedChecklists] = useState<Record<ReportChecklistSlot, boolean>>({
    agama: false,
    jatiDiri: false,
    steam: false,
    p5: false,
  });
  const [uploadingSlot, setUploadingSlot] = useState<ReportPhotoSlot | null>(null);
  const [status, setStatus] = useState<'draf' | 'final'>('draf');
  const [saving, setSaving] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [exportingBulk, setExportingBulk] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedStudentId && students.length > 0) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  const selectedStudent = students.find((s) => s.id === selectedStudentId) || null;
  const existingReport = reports.find(
    (r) =>
      r.studentId === selectedStudentId &&
      r.semester === profile.activeSemester &&
      r.academicYear === profile.academicYear
  );

  useEffect(() => {
    setHeightCm(existingReport?.heightCm || '');
    setHeightNote(existingReport?.heightNote || '');
    setWeightKg(existingReport?.weightKg || '');
    setWeightNote(existingReport?.weightNote || '');
    setNarrativeAgama(existingReport?.narrativeAgama || '');
    setNarrativeJatiDiri(existingReport?.narrativeJatiDiri || '');
    setNarrativeLiterasiSteam(existingReport?.narrativeLiterasiSteam || '');
    setNarrativeP5(existingReport?.narrativeP5 || '');
    setReflectionParents(existingReport?.reflectionParents || '');
    setPhotoSlots({
      agama: initSlotIds(existingReport?.photoAgamaFileIds, existingReport?.photoAgamaFileId),
      jatiDiri: initSlotIds(
        existingReport?.photoJatiDiriFileIds,
        existingReport?.photoJatiDiriFileId
      ),
      steam: initSlotIds(existingReport?.photoSteamFileIds, existingReport?.photoSteamFileId),
      p5: initSlotIds(existingReport?.photoP5FileIds, existingReport?.photoP5FileId),
    });
    setCpChecklistLevels(
      normalizeChecklistLevels(existingReport?.cpChecklistLevels, existingReport?.cpChecklistIds)
    );
    setStatus(existingReport?.status || 'draf');
  }, [existingReport, selectedStudentId]);

  const imageFiles = useMemo(
    () =>
      files.filter((f) => {
        const m = (f.mimeType || '').toLowerCase();
        const n = (f.fileName || '').toLowerCase();
        return (
          m.includes('png') ||
          m.includes('jpeg') ||
          m.includes('jpg') ||
          n.endsWith('.png') ||
          n.endsWith('.jpg') ||
          n.endsWith('.jpeg')
        );
      }),
    [files]
  );

  const fileMap = useMemo(() => new Map(imageFiles.map((f) => [f.id, f])), [imageFiles]);

  const studentGalleryImages = useMemo(
    () => imageFiles.filter((f) => f.studentId === selectedStudentId),
    [imageFiles, selectedStudentId]
  );
  const otherGalleryImages = useMemo(
    () => imageFiles.filter((f) => f.studentId !== selectedStudentId),
    [imageFiles, selectedStudentId]
  );

  const handleAddGalleryPhoto = (slot: ReportPhotoSlot, fileId: string) => {
    if (!fileId) return;
    setPhotoSlots((prev) => {
      const current = prev[slot];
      if (current.includes(fileId) || current.length >= 3) return prev;
      return { ...prev, [slot]: [...current, fileId] };
    });
  };

  const handleRemoveSlotPhoto = (slot: ReportPhotoSlot, fileId: string) => {
    setPhotoSlots((prev) => ({
      ...prev,
      [slot]: prev[slot].filter((id) => id !== fileId),
    }));
  };

  const handleUploadSectionPhotos = async (
    slot: ReportPhotoSlot,
    fileList: FileList | null
  ) => {
    if (!fileList || fileList.length === 0 || !selectedStudent) return;
    const currentCount = photoSlots[slot].length;
    const remainingSlots = Math.max(0, 3 - currentCount);
    if (remainingSlots === 0) {
      onNotify(`Maksimal 3 foto untuk elemen ${SLOT_LABELS[slot]}.`, true);
      return;
    }

    const chosenFiles = Array.from(fileList).slice(0, remainingSlots);
    setUploadingSlot(slot);
    try {
      const uploadedRecords: MediaFileRecord[] = [];
      for (const file of chosenFiles) {
        const uploaded = await api.uploadMultipartFile({
          file,
          category: 'hasil_karya',
          studentId: selectedStudent.id,
          caption: `Foto Rapor ${SLOT_LABELS[slot]} — ${selectedStudent.nickname}`,
        });
        onFileArchived(uploaded);
        uploadedRecords.push(uploaded);
      }
      const uploadedIds = uploadedRecords.map((u) => u.id);
      setPhotoSlots((prev) => {
        const next = [...prev[slot]];
        for (const id of uploadedIds) {
          if (!next.includes(id) && next.length < 3) next.push(id);
        }
        return { ...prev, [slot]: next };
      });
      const tgRecords = uploadedRecords.filter((u) => u.storageProvider === 'telegram');
      if (tgRecords.length === uploadedRecords.length && tgRecords.length > 0) {
        const chLabel = tgRecords[0].telegramChannelLabel || 'Telegram';
        onNotify(
          `${uploadedIds.length} foto kegiatan ${SLOT_LABELS[slot]} langsung terkirim ke channel Telegram "${chLabel}" dan dipasang.`
        );
      } else {
        onNotify(
          `${uploadedIds.length} foto kegiatan ${SLOT_LABELS[slot]} dipasang di antrean lokal (otomatis terkirim saat Telegram terhubung).`
        );
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunggah foto kegiatan.', true);
    } finally {
      setUploadingSlot(null);
    }
  };

  const studentAssessments = assessments.filter((a) => a.studentId === selectedStudentId);
  const studentWorshipRecords = worshipRecords.filter(
    (r) =>
      r.studentId === selectedStudentId &&
      (!r.semester || r.semester === profile.activeSemester)
  );
  const worshipSummaryRows = worshipItems
    .map((item) => {
      const recs = studentWorshipRecords
        .filter((r) => r.worshipItemId === item.id)
        .slice()
        .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
      if (recs.length === 0) return null;
      return {
        item,
        count: recs.length,
        latest: recs[0],
      };
    })
    .filter((x): x is { item: WorshipItem; count: number; latest: WorshipRecord } => Boolean(x));

  const attendanceSummary = attendance
    .filter((a) => a.studentId === selectedStudentId)
    .reduce(
      (acc, rec) => {
        acc[rec.status] += 1;
        return acc;
      },
      { hadir: 0, izin: 0, sakit: 0, alpha: 0 }
    );

  const handleSetChecklistLevel = (
    indicatorId: string,
    level: ChecklistDevelopmentLevel
  ) => {
    setCpChecklistLevels((prev) => {
      const next = { ...prev };
      if (next[indicatorId] === level) {
        delete next[indicatorId];
      } else {
        next[indicatorId] = level;
      }
      return next;
    });
  };

  const handleClearSlotChecklist = (slot: ReportChecklistSlot) => {
    const slotIds = new Set(getIndicatorsBySlot(slot).map((item) => item.id));
    setCpChecklistLevels((prev) => {
      const next: Record<string, ChecklistDevelopmentLevel> = {};
      for (const [id, lvl] of Object.entries(prev)) {
        if (!slotIds.has(id)) next[id] = lvl;
      }
      return next;
    });
  };

  const handleInsertChecklistToNarrative = (slot: ReportChecklistSlot) => {
    if (!selectedStudent) return;
    const composed = composeChecklistNarrative(slot, cpChecklistLevels, selectedStudent.nickname);
    if (!composed) {
      onNotify('Pilih tingkat perkembangan minimal 1 indikator pada bagian ini terlebih dahulu.', true);
      return;
    }

    const appendText = (current: string) =>
      current.trim() ? `${current.trim()}\n\n${composed}` : composed;

    if (slot === 'agama') setNarrativeAgama(appendText);
    else if (slot === 'jatiDiri') setNarrativeJatiDiri(appendText);
    else if (slot === 'steam') setNarrativeLiterasiSteam(appendText);
    else setNarrativeP5(appendText);

    onNotify(`Poin capaian ${CP_2025_SLOT_META[slot].title} disisipkan ke kolom narasi.`);
  };

  const [aiPickerMode, setAiPickerMode] = useState<
    'assessments_and_checklist' | 'checklist_only' | null
  >(null);
  const [templateGallerySlot, setTemplateGallerySlot] = useState<ReportNarrativeSlot | null>(null);
  const [templateToneFilter, setTemplateToneFilter] = useState<'ALL' | NarrativeTemplateTone>(
    'ALL'
  );

  const openAiPicker = (mode: 'assessments_and_checklist' | 'checklist_only') => {
    if (!selectedStudent) return;
    if (mode === 'checklist_only' && cpChecklistIds.length === 0) {
      onNotify(
        'Tandai minimal satu indikator ceklis BB/MB/BSH/BSB terlebih dahulu sebelum membuat narasi AI dari ceklis.',
        true
      );
      return;
    }
    setAiPickerMode(mode);
  };

  const handleGenerateAi = async (preferredAiEntryId: string) => {
    if (!selectedStudent || !aiPickerMode) return;
    const mode = aiPickerMode;
    setAiPickerMode(null);
    setGeneratingAi(true);
    try {
      const draft = await api.generateRaporAi({
        student: selectedStudent,
        semester: profile.activeSemester,
        assessments: studentAssessments,
        attendanceSummary,
        cpChecklistIds,
        cpChecklistLevels,
        sourceMode: mode,
        preferredAiEntryId,
      });
      setNarrativeAgama(draft.narrativeAgama || '');
      setNarrativeJatiDiri(draft.narrativeJatiDiri || '');
      setNarrativeLiterasiSteam(draft.narrativeLiterasiSteam || '');
      if (draft.narrativeP5) {
        setNarrativeP5(draft.narrativeP5);
      }
      setReflectionParents(draft.reflectionParents || '');
      const viaNote = draft.aiMeta
        ? ` (${draft.aiMeta.label} · ${draft.aiMeta.model}${
            draft.aiMeta.failoverUsed ? ', pindah otomatis' : ''
          })`
        : '';
      onNotify(
        mode === 'checklist_only'
          ? `Narasi rapor berbasis ceklis (${cpChecklistIds.length} indikator) untuk ${selectedStudent.nickname} berhasil disusun AI${viaNote}.`
          : `Draf narasi rapor untuk ${selectedStudent.nickname} berhasil dirangkum oleh Asisten AI${viaNote}.`
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menyusun draf narasi rapor.',
        true
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const applyNarrativeTemplate = (
    slot: ReportNarrativeSlot,
    filledText: string,
    mode: 'append' | 'replace'
  ) => {
    const updateValue = (prev: string) => {
      if (mode === 'replace' || !prev.trim()) return filledText;
      return `${prev.trim()}\n\n${filledText}`;
    };
    if (slot === 'agama') setNarrativeAgama(updateValue);
    else if (slot === 'jatiDiri') setNarrativeJatiDiri(updateValue);
    else if (slot === 'steam') setNarrativeLiterasiSteam(updateValue);
    else if (slot === 'p5') setNarrativeP5(updateValue);
    else setReflectionParents(updateValue);

    onNotify(
      `Template penyemangat "${REPORT_NARRATIVE_SLOT_LABELS[slot]}" ${
        mode === 'replace' ? 'diterapkan' : 'ditambahkan'
      }.`
    );
  };

  const handleSave = async (nextStatus?: 'draf' | 'final') => {
    if (!selectedStudent) return;
    const finalStatus = nextStatus ?? status;
    setSaving(true);
    try {
      const saved = await api.saveReport({
        id: existingReport?.id,
        studentId: selectedStudent.id,
        semester: profile.activeSemester,
        academicYear: profile.academicYear,
        narrativeAgama,
        narrativeJatiDiri,
        narrativeLiterasiSteam,
        narrativeP5,
        reflectionParents,
        heightCm: heightCm.trim(),
        heightNote: heightNote.trim(),
        weightKg: weightKg.trim(),
        weightNote: weightNote.trim(),
        photoAgamaFileId: photoSlots.agama[0] || null,
        photoJatiDiriFileId: photoSlots.jatiDiri[0] || null,
        photoSteamFileId: photoSlots.steam[0] || null,
        photoP5FileId: photoSlots.p5[0] || null,
        photoAgamaFileIds: photoSlots.agama,
        photoJatiDiriFileIds: photoSlots.jatiDiri,
        photoSteamFileIds: photoSlots.steam,
        photoP5FileIds: photoSlots.p5,
        cpChecklistIds,
        cpChecklistLevels,
        status: finalStatus,
      });
      setStatus(saved.status);
      onReportSaved(saved);
      onNotify(`Rapor ${selectedStudent.nickname} disimpan (${saved.status.toUpperCase()}).`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan rapor.', true);
    } finally {
      setSaving(false);
    }
  };

  const buildDraftPayload = useCallback(
    (): Partial<SemesterReport> => ({
      semester: profile.activeSemester,
      academicYear: profile.academicYear,
      narrativeAgama,
      narrativeJatiDiri,
      narrativeLiterasiSteam,
      narrativeP5,
      reflectionParents,
      heightCm: heightCm.trim(),
      heightNote: heightNote.trim(),
      weightKg: weightKg.trim(),
      weightNote: weightNote.trim(),
      photoAgamaFileId: photoSlots.agama[0] || null,
      photoJatiDiriFileId: photoSlots.jatiDiri[0] || null,
      photoSteamFileId: photoSlots.steam[0] || null,
      photoP5FileId: photoSlots.p5[0] || null,
      photoAgamaFileIds: photoSlots.agama,
      photoJatiDiriFileIds: photoSlots.jatiDiri,
      photoSteamFileIds: photoSlots.steam,
      photoP5FileIds: photoSlots.p5,
      cpChecklistIds,
      cpChecklistLevels,
      status,
    }),
    [
      profile.activeSemester,
      profile.academicYear,
      narrativeAgama,
      narrativeJatiDiri,
      narrativeLiterasiSteam,
      narrativeP5,
      reflectionParents,
      heightCm,
      heightNote,
      weightKg,
      weightNote,
      photoSlots,
      cpChecklistIds,
      cpChecklistLevels,
      status,
    ]
  );

  const loadDocxPreview = useCallback(async () => {
    if (!selectedStudent) return;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const { blob } = await api.exportRaporDocx({
        studentId: selectedStudent.id,
        reportDraft: buildDraftPayload(),
        templateType: templateVariant,
      });
      setPreviewBlob(blob);
    } catch (error) {
      setPreviewBlob(null);
      setPreviewError(
        error instanceof Error ? error.message : 'Gagal membuat pratinjau rapor DOCX.'
      );
    } finally {
      setPreviewLoading(false);
    }
  }, [selectedStudent, buildDraftPayload, templateVariant]);

  useEffect(() => {
    if (printMode && selectedStudent) {
      loadDocxPreview();
    }
  }, [printMode, selectedStudent, loadDocxPreview]);

  const handleDownloadDocx = async () => {
    if (!selectedStudent) return;
    setExportingDocx(true);
    try {
      const { blob, fileName } = await api.exportRaporDocx({
        studentId: selectedStudent.id,
        reportDraft: buildDraftPayload(),
        templateType: templateVariant,
      });
      triggerBlobDownload(blob, fileName);
      onNotify(`Rapor DOCX ${selectedStudent.nickname} berhasil diunduh.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengekspor rapor DOCX.', true);
    } finally {
      setExportingDocx(false);
    }
  };

  const handleBulkExportZip = async () => {
    setExportingBulk(true);
    try {
      const { blob, fileName } = await api.exportRaporBulkZip(templateVariant);
      triggerBlobDownload(blob, fileName);
      onNotify(`Arsip ZIP rapor seluruh kelas (${students.length} anak) berhasil diunduh.`);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal mengekspor massal rapor kelas.',
        true
      );
    } finally {
      setExportingBulk(false);
    }
  };

  const handleArchiveReport = async () => {
    if (!selectedStudent) return;
    setArchiving(true);
    try {
      const { file } = await api.archiveRaporDocx({
        studentId: selectedStudent.id,
        reportDraft: buildDraftPayload(),
        templateType: templateVariant,
      });
      onFileArchived(file);
      onNotify(
        file.storageProvider === 'telegram'
          ? `Dokumen Rapor DOCX langsung dikirim ke channel Telegram "${file.telegramChannelLabel || 'Arsip'}".`
          : 'Dokumen Rapor DOCX disimpan di antrean lokal (otomatis dikirim saat Telegram terhubung).'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengarsipkan rapor.', true);
    } finally {
      setArchiving(false);
    }
  };

  const renderCpPhotoPicker = (slot: ReportPhotoSlot) => {
    const selectedIds = photoSlots[slot];
    const remaining = 3 - selectedIds.length;
    const availStudent = studentGalleryImages.filter((f) => !selectedIds.includes(f.id));
    const availOther = otherGalleryImages.filter((f) => !selectedIds.includes(f.id));

    return (
      <div className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-3 dark:border-[#2C342F] dark:bg-[#202622]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px]">
            <ImagePlus className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
            <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Foto Kegiatan (<code className="font-mono">{SLOT_TOKENS[slot]}</code>)
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
            {selectedIds.length}/3 foto · 1 baris horizontal
          </span>
        </div>

        {selectedIds.length > 0 && (
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {selectedIds.map((fileId, index) => {
              const fileRec = fileMap.get(fileId);
              return (
                <div
                  key={fileId}
                  className="relative overflow-hidden rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]"
                >
                  {fileRec ? (
                    <MediaThumbnail file={fileRec} className="h-20 w-full" />
                  ) : (
                    <div className="flex h-20 items-center justify-center px-2 text-center text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                      Foto #{index + 1}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveSlotPhoto(slot, fileId)}
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#1F2421]/80 text-white hover:bg-[#B91C1C] dark:bg-black/80"
                    title="Hapus foto dari rapor"
                    aria-label="Hapus foto dari rapor"
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <p className="truncate border-t border-[#E4DFD5] px-2 pt-1 text-[10px] text-[#5C645E] dark:border-[#2C342F] dark:text-[#A3AFA8]">
                    {fileRec?.fileName || `Foto ${index + 1}`}
                  </p>
                  {fileRec && (
                    <p
                      className={`truncate px-2 pb-1 text-[10px] font-medium ${
                        fileRec.storageProvider === 'telegram'
                          ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                          : fileRec.localPath?.startsWith('sample:')
                            ? 'text-[#5C645E] dark:text-[#A3AFA8]'
                            : 'text-[#C97A2B] dark:text-[#E89D4F]'
                      }`}
                    >
                      {fileRec.storageProvider === 'telegram'
                        ? `Telegram · ${fileRec.telegramChannelLabel || 'Arsip'}`
                        : fileRec.localPath?.startsWith('sample:')
                          ? 'Contoh Bawaan'
                          : 'Antrean Lokal'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {remaining > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <select
              value=""
              onChange={(e) => {
                handleAddGalleryPhoto(slot, e.target.value);
                e.currentTarget.value = '';
              }}
              className="min-w-0 flex-1 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            >
              <option value="">
                + Pilih dari galeri anak / brankas ({remaining} slot tersisa)
              </option>
              {availStudent.length > 0 && (
                <optgroup label={`Foto ${selectedStudent?.nickname || 'Anak'}`}>
                  {availStudent.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fileName}
                    </option>
                  ))}
                </optgroup>
              )}
              {availOther.length > 0 && (
                <optgroup label="Foto Lainnya di Brankas">
                  {availOther.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fileName}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]">
              <Upload className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>
                {uploadingSlot === slot
                  ? 'Mengunggah...'
                  : `Unggah Foto (maks. ${remaining})`}
              </span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg"
                className="hidden"
                disabled={uploadingSlot !== null}
                onChange={(e) => {
                  const filesChosen = e.target.files;
                  handleUploadSectionPhotos(slot, filesChosen);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        )}
      </div>
    );
  };

  const renderCpChecklistPanel = (slot: ReportChecklistSlot) => {
    const meta = CP_2025_SLOT_META[slot];
    const indicators = getIndicatorsBySlot(slot);
    const levelCounts: Record<ChecklistDevelopmentLevel, number> = {
      BB: 0,
      MB: 0,
      BSH: 0,
      BSB: 0,
    };
    let assessedCount = 0;
    for (const item of indicators) {
      const lvl = cpChecklistLevels[item.id];
      if (lvl) {
        assessedCount += 1;
        levelCounts[lvl] += 1;
      }
    }
    const isExpanded = expandedChecklists[slot];

    const grouped = new Map<string, typeof indicators>();
    for (const item of indicators) {
      const list = grouped.get(item.subElement) ?? [];
      list.push(item);
      grouped.set(item.subElement, list);
    }

    const levelActiveClass = (lvl: ChecklistDevelopmentLevel) => {
      if (lvl === 'BB') {
        return 'border-[#C97A2B] bg-[#C97A2B]/15 text-[#9A5816] dark:border-[#E89D4F] dark:bg-[#E89D4F]/20 dark:text-[#F3BA78]';
      }
      if (lvl === 'MB') {
        return 'border-[#B78A22] bg-[#FEF3C7] text-[#92620E] dark:border-[#D9A938] dark:bg-amber-950/50 dark:text-amber-300';
      }
      if (lvl === 'BSH') {
        return 'border-[#2F6F5E] bg-[#2F6F5E]/15 text-[#2F6F5E] dark:border-[#57B89E] dark:bg-[#57B89E]/20 dark:text-[#57B89E]';
      }
      return 'border-[#15803D] bg-[#DCFCE7] text-[#166534] dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300';
    };

    const nonZeroBreakdown = (['BSB', 'BSH', 'MB', 'BB'] as ChecklistDevelopmentLevel[])
      .filter((lvl) => levelCounts[lvl] > 0)
      .map((lvl) => `${levelCounts[lvl]} ${lvl}`)
      .join(' · ');

    return (
      <div className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] dark:border-[#2C342F] dark:bg-[#202622]">
        <button
          type="button"
          onClick={() =>
            setExpandedChecklists((prev) => ({ ...prev, [slot]: !prev[slot] }))
          }
          aria-expanded={isExpanded}
          className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[#F2EFE9]/70 dark:hover:bg-[#29312C]/70"
        >
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <BookCheck className="h-3.5 w-3.5 shrink-0 text-[#2F6F5E] dark:text-[#57B89E]" />
            <span className="truncate font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Ceklis Capaian Perkembangan (BB / MB / BSH / BSB)
            </span>
            <span className="hidden truncate text-[11px] text-[#5C645E] sm:inline dark:text-[#A3AFA8]">
              · {meta.referenceLabel}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`font-mono text-[11px] tabular-nums ${
                assessedCount > 0
                  ? 'font-semibold text-[#2F6F5E] dark:text-[#57B89E]'
                  : 'text-[#5C645E] dark:text-[#A3AFA8]'
              }`}
            >
              {assessedCount}/{indicators.length} dinilai
              {nonZeroBreakdown ? ` · ${nonZeroBreakdown}` : ''}
            </span>
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#5C645E] dark:text-[#A3AFA8]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#5C645E] dark:text-[#A3AFA8]" />
            )}
          </div>
        </button>

        {isExpanded && (
          <div className="space-y-3 border-t border-[#E4DFD5] px-3 py-3 dark:border-[#2C342F]">
            <div className="space-y-1.5">
              <p className="text-[11px] leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                {meta.referenceLabel} — {meta.referenceNote} Pilih tingkat perkembangan{' '}
                {selectedStudent?.nickname || 'anak'} pada indikator yang teramati:
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 rounded-md border border-[#E4DFD5]/80 bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
                <span>
                  <strong className="text-[#9A5816] dark:text-[#F3BA78]">BB</strong>: Belum Berkembang
                </span>
                <span>
                  <strong className="text-[#92620E] dark:text-amber-300">MB</strong>: Mulai Berkembang
                </span>
                <span>
                  <strong className="text-[#2F6F5E] dark:text-[#57B89E]">BSH</strong>: Sesuai Harapan
                </span>
                <span>
                  <strong className="text-[#166534] dark:text-emerald-300">BSB</strong>: Sangat Baik
                </span>
                <span className="text-[10px] opacity-80">(klik ulang tombol aktif untuk mengosongkan)</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {Array.from(grouped.entries()).map(([subElement, items]) => (
                <div key={subElement} className="space-y-1">
                  <p className="text-[11px] font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    {subElement}
                  </p>
                  <div className="divide-y divide-[#E4DFD5]/70 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#181D1A]">
                    {items.map((item) => {
                      const activeLevel = cpChecklistLevels[item.id];
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col justify-between gap-2 px-3 py-2 text-xs leading-relaxed sm:flex-row sm:items-center"
                        >
                          <span
                            className={
                              activeLevel
                                ? 'font-medium text-[#1F2421] dark:text-[#EDF1EE]'
                                : 'text-[#5C645E] dark:text-[#A3AFA8]'
                            }
                          >
                            {item.label}
                          </span>
                          <div
                            className="inline-flex shrink-0 items-center gap-1 self-end sm:self-center"
                            role="group"
                            aria-label={`Tingkat capaian untuk ${item.label}`}
                          >
                            {CHECKLIST_LEVEL_OPTIONS.map((opt) => {
                              const isSelected = activeLevel === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  title={`${opt.title} — ${opt.description}`}
                                  aria-pressed={isSelected}
                                  onClick={() => handleSetChecklistLevel(item.id, opt.value)}
                                  className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                    isSelected
                                      ? levelActiveClass(opt.value)
                                      : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] hover:border-[#CFC8BA] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:border-[#3E4A43] dark:hover:text-[#EDF1EE]'
                                  }`}
                                >
                                  {opt.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleInsertChecklistToNarrative(slot)}
                disabled={assessedCount === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F6F5E] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap transition-colors hover:bg-[#2F6F5E]/10 disabled:cursor-not-allowed disabled:border-[#E4DFD5] disabled:text-[#5C645E]/60 dark:border-[#57B89E] dark:bg-[#181D1A] dark:text-[#57B89E] dark:hover:bg-[#57B89E]/15 dark:disabled:border-[#2C342F] dark:disabled:text-[#A3AFA8]/50"
              >
                <CornerDownLeft className="h-3.5 w-3.5" />
                <span>Sisipkan Poin Capaian ke Narasi</span>
              </button>

              {assessedCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleClearSlotChecklist(slot)}
                  className="text-xs text-[#5C645E] underline-offset-2 hover:text-[#1F2421] hover:underline dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
                >
                  Kosongkan bagian ini
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (!selectedStudent) {
    return (
      <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-12 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
        <p className="text-sm text-[#5C645E] dark:text-[#A3AFA8]">
          Tambahkan data anak didik terlebih dahulu untuk menyusun Rapor Narasi Semester.
        </p>
      </div>
    );
  }

  if (printMode) {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPrintMode(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Kembali ke Editor Rapor</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E4DFD5] bg-[#F2EFE9] p-1 dark:border-[#2C342F] dark:bg-[#202622]">
              <button
                type="button"
                onClick={() => setTemplateVariant('rapor')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  templateVariant === 'rapor'
                    ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Kurikulum Merdeka
              </button>
              <button
                type="button"
                onClick={() => setTemplateVariant('rapor_pm')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  templateVariant === 'rapor_pm'
                    ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Pembelajaran Mendalam
              </button>
            </div>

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
              onClick={handleArchiveReport}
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

  return (
    <div className="space-y-6">
      {/* Top Selector */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A] xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
              Pilih Anak Didik
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm font-medium text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.nickname})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
              Varian Template Rapor
            </span>
            <div className="inline-flex rounded-lg border border-[#E4DFD5] bg-[#F2EFE9] p-1 dark:border-[#2C342F] dark:bg-[#202622]">
              <button
                type="button"
                onClick={() => setTemplateVariant('rapor')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  templateVariant === 'rapor'
                    ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Kurikulum Merdeka
              </button>
              <button
                type="button"
                onClick={() => setTemplateVariant('rapor_pm')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  templateVariant === 'rapor_pm'
                    ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Pembelajaran Mendalam
              </button>
            </div>
          </div>

          <div className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            <p className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              {profile.activeSemester} · {profile.academicYear}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5">
              {status === 'final' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span className="font-medium text-[#2F6F5E] dark:text-[#57B89E]">Status: Rapor Final</span>
                </>
              ) : (
                <>
                  <FileEdit className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                  <span className="font-medium text-[#C97A2B] dark:text-[#E89D4F]">Status: Draf Penyusunan</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAiPicker('assessments_and_checklist')}
            disabled={generatingAi}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2F6F5E] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:bg-[#2F6F5E]/10 disabled:opacity-60 dark:border-[#57B89E] dark:bg-[#202622] dark:text-[#57B89E] dark:hover:bg-[#57B89E]/15"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {generatingAi
                ? 'Merangkum Narasi...'
                : 'Rangkum Narasi dari Asesmen (AI)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openAiPicker('checklist_only')}
            disabled={generatingAi}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>
              {generatingAi
                ? 'Menyusun Narasi...'
                : `Buat Narasi AI dari Ceklis (${cpChecklistIds.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTemplateToneFilter('ALL');
              setTemplateGallerySlot('reflection');
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <BookOpenText className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
            <span>Galeri Template &amp; Saran</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadDocx}
            disabled={exportingDocx}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <Download className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
            <span>{exportingDocx ? 'Mengunduh...' : 'Unduh DOCX'}</span>
          </button>

          <button
            type="button"
            onClick={handleBulkExportZip}
            disabled={exportingBulk}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <FileArchive className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
            <span>{exportingBulk ? 'Mengemas ZIP...' : 'Ekspor Massal Kelas (ZIP)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setPrintMode(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            <Printer className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
            <span>Pratinjau Cetak</span>
          </button>
        </div>
      </div>

      {/* 2-Column Split: Evidence Left, Narrative Editor Right */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A] lg:col-span-5">
          <h2 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Bukti Observasi {selectedStudent.nickname}
          </h2>
          <p className="mt-1 font-mono text-xs tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
            Hadir {attendanceSummary.hadir} · Izin {attendanceSummary.izin} · Sakit{' '}
            {attendanceSummary.sakit} · Alpha {attendanceSummary.alpha}
          </p>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-[#2F6F5E] dark:text-[#57B89E]">
            Acuan CP 2025: {cpChecklistIds.length} indikator dinilai (BB/MB/BSH/BSB) untuk AI &amp; penulisan narasi
          </p>

          <div className="mt-4 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] dark:divide-[#2C342F] dark:border-[#2C342F]">
            {studentAssessments.length === 0 ? (
              <p className="py-6 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Belum ada catatan asesmen untuk {selectedStudent.nickname}. Anda tetap dapat menulis
                narasi atau menggunakan Asisten AI untuk draf awal.
              </p>
            ) : (
              studentAssessments.map((a) => (
                <div key={a.id} className="py-3.5">
                  <p className="font-mono text-xs tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                    {a.observedDate} · {a.instrumentType.replace('_', ' ')} · {a.cpElement}
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">{a.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    {a.observationNotes}
                  </p>
                  {a.childQuote && (
                    <p className="mt-1 text-xs italic text-[#5C645E] dark:text-[#A3AFA8]">{a.childQuote}</p>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="mt-5 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                Tabel Perkembangan Hafalan (Tampil Sebelum Agama di Rapor)
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                {worshipSummaryRows.filter((r) => r.item.category === 'hafalan').length} materi
              </span>
            </div>

            {(() => {
              const hafalanRows = worshipSummaryRows.filter((r) => r.item.category === 'hafalan');
              if (hafalanRows.length === 0) {
                return (
                  <p className="mt-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    Belum ada catatan hafalan untuk {selectedStudent.nickname} pada semester ini.
                  </p>
                );
              }
              return (
                <div className="mt-2.5 overflow-x-auto rounded-lg border border-[#E4DFD5] dark:border-[#2C342F]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#EAF2EF] text-[#1F2421] dark:bg-[#202622] dark:text-[#EDF1EE]">
                      <tr>
                        <th className="px-2.5 py-1.5 font-semibold">Materi</th>
                        <th className="px-2 py-1.5 text-center font-semibold">Setoran</th>
                        <th className="px-2 py-1.5 text-center font-semibold">Capaian</th>
                        <th className="px-2 py-1.5 text-center font-semibold">Tanggal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4DFD5] bg-[#FFFFFF] dark:divide-[#2C342F] dark:bg-[#181D1A]">
                      {hafalanRows.map(({ item, count, latest }) => (
                        <tr key={item.id}>
                          <td className="px-2.5 py-1.5 font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                            {item.title}
                            {latest.teacherNote ? (
                              <span className="block text-[10px] font-normal text-[#5C645E] dark:text-[#A3AFA8]">
                                {latest.teacherNote}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-2 py-1.5 text-center font-mono tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                            {count}x
                          </td>
                          <td className="px-2 py-1.5 text-center font-mono font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                            {latest.achievement}
                          </td>
                          <td className="px-2 py-1.5 text-center font-mono tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                            {latest.recordedDate}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>

          <div className="mt-5 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                Rekap Doa, Hafalan &amp; Sholat (Lampiran DOCX)
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                {studentWorshipRecords.length} catatan
              </span>
            </div>

            {worshipSummaryRows.length === 0 ? (
              <p className="mt-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Belum ada catatan jurnal Doa, Hafalan, atau Sholat untuk {selectedStudent.nickname}.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-[#E4DFD5] rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#202622]">
                {worshipSummaryRows.map(({ item, count, latest }) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#1F2421] dark:text-[#EDF1EE]">{item.title}</p>
                      <p className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                        {item.category === 'doa'
                          ? 'Doa Harian'
                          : item.category === 'hafalan'
                            ? 'Hafalan'
                            : 'Sholat'}{' '}
                        · {count}x ·{' '}
                        <span className="font-mono tabular-nums">{latest.recordedDate}</span>
                      </p>
                    </div>
                    <span className="shrink-0 rounded border border-[#2F6F5E]/30 bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#2F6F5E] dark:border-[#57B89E]/35 dark:bg-[#181D1A] dark:text-[#57B89E]">
                      {latest.achievement}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A] lg:col-span-7">
          {/* Pertumbuhan Fisik / Antropometri */}
          <div className="border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F]">
            <p className="mb-2.5 text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Pertumbuhan Fisik Anak (Antropometri)
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Tinggi Badan (cm)
                </label>
                <input
                  type="text"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  placeholder="108"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Keterangan TB
                </label>
                <input
                  type="text"
                  value={heightNote}
                  onChange={(e) => setHeightNote(e.target.value)}
                  placeholder="Normal / Sesuai Usia"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Berat Badan (kg)
                </label>
                <input
                  type="text"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="18.2"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Keterangan BB
                </label>
                <input
                  type="text"
                  value={weightNote}
                  onChange={(e) => setWeightNote(e.target.value)}
                  placeholder="Normal / Gizi Baik"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                1. Nilai Agama dan Budi Pekerti
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemplateToneFilter('ALL');
                  setTemplateGallerySlot('agama');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
              >
                <BookOpenText className="h-3 w-3 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>+ Template &amp; Saran</span>
              </button>
            </div>
            {renderCpChecklistPanel('agama')}
            <textarea
              rows={4}
              value={narrativeAgama}
              onChange={(e) => setNarrativeAgama(e.target.value)}
              placeholder="Tuliskan perkembangan nilai agama, rasa syukur, dan budi pekerti anak..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2.5 text-sm leading-relaxed text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
            {renderCpPhotoPicker('agama')}
          </div>

          <div className="space-y-2.5 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                2. Jati Diri
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemplateToneFilter('ALL');
                  setTemplateGallerySlot('jatiDiri');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
              >
                <BookOpenText className="h-3 w-3 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>+ Template &amp; Saran</span>
              </button>
            </div>
            {renderCpChecklistPanel('jatiDiri')}
            <textarea
              rows={4}
              value={narrativeJatiDiri}
              onChange={(e) => setNarrativeJatiDiri(e.target.value)}
              placeholder="Tuliskan perkembangan emosi, kemandirian, sosial, dan motorik anak..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2.5 text-sm leading-relaxed text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
            {renderCpPhotoPicker('jatiDiri')}
          </div>

          <div className="space-y-2.5 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                3. Dasar-dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemplateToneFilter('ALL');
                  setTemplateGallerySlot('steam');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
              >
                <BookOpenText className="h-3 w-3 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>+ Template &amp; Saran</span>
              </button>
            </div>
            {renderCpChecklistPanel('steam')}
            <textarea
              rows={4}
              value={narrativeLiterasiSteam}
              onChange={(e) => setNarrativeLiterasiSteam(e.target.value)}
              placeholder="Tuliskan ketertarikan anak dalam berkomunikasi, bernalar, bereksperimen, dan berkarya..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2.5 text-sm leading-relaxed text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
            {renderCpPhotoPicker('steam')}
          </div>

          <div className="space-y-2.5 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                {templateVariant === 'rapor_pm'
                  ? '4. Kokurikuler (Pembelajaran Mendalam)'
                  : '4. Projek / Kokurikuler (P5)'}
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemplateToneFilter('ALL');
                  setTemplateGallerySlot('p5');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
              >
                <BookOpenText className="h-3 w-3 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>+ Template &amp; Saran</span>
              </button>
            </div>
            {renderCpChecklistPanel('p5')}
            <textarea
              rows={3}
              value={narrativeP5}
              onChange={(e) => setNarrativeP5(e.target.value)}
              placeholder="Tuliskan keterlibatan, kolaborasi, dan karya anak pada kegiatan kokurikuler / projek..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2.5 text-sm leading-relaxed text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
            {renderCpPhotoPicker('p5')}
          </div>

          <div className="border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                5. Refleksi &amp; Saran Penguatan Bersama Orang Tua
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemplateToneFilter('ALL');
                  setTemplateGallerySlot('reflection');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
              >
                <BookOpenText className="h-3 w-3 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>+ Template Penyemangat</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={reflectionParents}
              onChange={(e) => setReflectionParents(e.target.value)}
              placeholder="Saran kegiatan sederhana yang dapat dilanjutkan ayah/bunda di rumah..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2.5 text-sm leading-relaxed text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <button
              type="button"
              onClick={() => handleSave('draf')}
              disabled={saving}
              className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              Simpan sebagai Draf
            </button>
            <button
              type="button"
              onClick={() => handleSave('final')}
              disabled={saving}
              className="rounded-lg bg-[#2F6F5E] px-5 py-2 text-sm font-medium text-white hover:bg-[#25594B] disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Tandai Final & Simpan'}
            </button>
          </div>
        </section>
      </div>

      {/* AI Provider & Key Picker Modal */}
      <AiPickerModal
        open={aiPickerMode !== null}
        title={
          aiPickerMode === 'checklist_only'
            ? 'Pilih Penyedia AI — Narasi dari Ceklis'
            : 'Pilih Penyedia AI — Rangkum Narasi Rapor'
        }
        subtitle={
          aiPickerMode === 'checklist_only'
            ? `Menyusun narasi hangat dan saran orang tua khusus dari ${cpChecklistIds.length} indikator ceklis ${selectedStudent.nickname}.`
            : `Merangkum ${studentAssessments.length} bukti asesmen dan ${cpChecklistIds.length} indikator ceklis untuk ${selectedStudent.nickname}.`
        }
        confirmLabel={
          aiPickerMode === 'checklist_only' ? 'Buat Narasi dari Ceklis' : 'Rangkum Narasi AI'
        }
        onClose={() => setAiPickerMode(null)}
        onConfirm={(entryId) => void handleGenerateAi(entryId)}
        onOpenConnectionSettings={onOpenConnectionSettings}
      />

      {/* Galeri Template Narasi Penyemangat & Saran Orang Tua */}
      {templateGallerySlot !== null && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-gallery-title"
        >
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#E4DFD5] bg-[#FFFFFF] shadow-xl sm:rounded-2xl dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E4DFD5] px-5 py-4 dark:border-[#2C342F]">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpenText className="h-4 w-4 shrink-0 text-[#C97A2B] dark:text-[#E89D4F]" />
                  <h3
                    id="template-gallery-title"
                    className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]"
                  >
                    Galeri Template Narasi Penyemangat &amp; Saran Orang Tua
                  </h3>
                </div>
                <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  Nama anak otomatis disesuaikan ke <strong className="text-[#1F2421] dark:text-[#EDF1EE]">Ananda {selectedStudent.nickname}</strong>. Pilih bagian rapor dan gaya kalimat yang paling cocok.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateGallerySlot(null)}
                aria-label="Tutup galeri template"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4DFD5] text-[#5C645E] hover:bg-[#FAF8F4] dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#202622]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Slot Tabs & Tone Filter */}
            <div className="space-y-3 border-b border-[#E4DFD5] bg-[#FAF8F4] px-5 py-3 dark:border-[#2C342F] dark:bg-[#141816]">
              <div className="flex flex-wrap gap-1.5">
                {(['agama', 'jatiDiri', 'steam', 'p5', 'reflection'] as ReportNarrativeSlot[]).map(
                  (slotKey) => {
                    const active = templateGallerySlot === slotKey;
                    return (
                      <button
                        key={slotKey}
                        type="button"
                        onClick={() => setTemplateGallerySlot(slotKey)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white'
                            : 'border-[#E4DFD5] bg-[#FFFFFF] text-[#5C645E] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                        }`}
                      >
                        {REPORT_NARRATIVE_SLOT_LABELS[slotKey]}
                      </button>
                    );
                  }
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Nuansa:
                </span>
                <button
                  type="button"
                  onClick={() => setTemplateToneFilter('ALL')}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                    templateToneFilter === 'ALL'
                      ? 'border-[#C97A2B] bg-[#C97A2B]/15 text-[#9A5816] dark:border-[#E89D4F] dark:text-[#F3BA78]'
                      : 'border-[#E4DFD5] bg-[#FFFFFF] text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]'
                  }`}
                >
                  Semua
                </button>
                {NARRATIVE_TEMPLATE_TONES.map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setTemplateToneFilter(tone)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                      templateToneFilter === tone
                        ? 'border-[#C97A2B] bg-[#C97A2B]/15 text-[#9A5816] dark:border-[#E89D4F] dark:text-[#F3BA78]'
                        : 'border-[#E4DFD5] bg-[#FFFFFF] text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]'
                    }`}
                  >
                    {tone}
                  </button>
                ))}
              </div>
            </div>

            {/* Template List */}
            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {REPORT_NARRATIVE_TEMPLATES.filter(
                (item) =>
                  item.slot === templateGallerySlot &&
                  (templateToneFilter === 'ALL' || item.tone === templateToneFilter)
              ).map((item) => {
                const previewText = fillNarrativeTemplate(item.text, selectedStudent.nickname);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] p-4 dark:border-[#2C342F] dark:bg-[#141816]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                        {item.title}
                      </p>
                      <span className="text-[11px] font-medium text-[#2F6F5E] dark:text-[#57B89E]">
                        {item.tone}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                      {previewText}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          applyNarrativeTemplate(item.slot, previewText, 'replace');
                          setTemplateGallerySlot(null);
                        }}
                        className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
                      >
                        Ganti Isi Kolom
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          applyNarrativeTemplate(item.slot, previewText, 'append');
                          setTemplateGallerySlot(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#2F6F5E] px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-[#25594B]"
                      >
                        <CornerDownLeft className="h-3 w-3" />
                        <span>Sisipkan ke Kolom</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
