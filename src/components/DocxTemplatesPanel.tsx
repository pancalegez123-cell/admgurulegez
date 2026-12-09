import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FileText,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  DocxTemplateInfo,
  DocxTemplateType,
  PlaceholderGuideItem,
} from '../types/paud';
import { api, triggerBlobDownload } from '../lib/api';
import { DocxPreviewSheet } from './DocxPreviewSheet';

interface DocxTemplatesPanelProps {
  onNotify: (msg: string, isError?: boolean) => void;
}

type PreviewMode = 'sample' | 'raw';

const TEMPLATE_TABS: Array<{ id: DocxTemplateType; label: string; shortLabel: string }> = [
  { id: 'rapor', label: 'Rapor Kurikulum Merdeka', shortLabel: 'Rapor Merdeka' },
  {
    id: 'rapor_pm',
    label: 'Rapor Pembelajaran Mendalam',
    shortLabel: 'Pembelajaran Mendalam',
  },
  { id: 'modul', label: 'Modul Ajar / RPPH', shortLabel: 'Modul Ajar' },
  { id: 'biodata', label: 'Biodata & Rekap Anak', shortLabel: 'Biodata Anak' },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function DocxTemplatesPanel({ onNotify }: DocxTemplatesPanelProps) {
  const [templates, setTemplates] = useState<DocxTemplateInfo[]>([]);
  const [guides, setGuides] = useState<Record<DocxTemplateType, PlaceholderGuideItem[]>>({
    rapor: [],
    rapor_pm: [],
    modul: [],
    biodata: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyType, setBusyType] = useState<DocxTemplateType | null>(null);
  const [syncingPm, setSyncingPm] = useState(false);
  const [activeType, setActiveType] = useState<DocxTemplateType>('rapor');
  const [convertPlaceholders, setConvertPlaceholders] = useState(true);
  const [applyFonts, setApplyFonts] = useState(true);
  const [guideSearch, setGuideSearch] = useState('');
  const [lastConversionInfo, setLastConversionInfo] = useState<{
    type: DocxTemplateType;
    convertedCount: number;
    convertedTags: string[];
    fontApplied: boolean;
  } | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('sample');
  const [previewRevision, setPreviewRevision] = useState(0);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewFileName, setPreviewFileName] = useState<string>('pratinjau_rapor_sample.docx');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const previewSeqRef = useRef(0);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getTemplates();
      setTemplates(data.templates);
      setGuides(data.guides);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal memuat daftar template DOCX.',
        true
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const loadPreview = useCallback(async (type: DocxTemplateType, mode: PreviewMode) => {
    const seq = ++previewSeqRef.current;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const { blob, fileName } = await api.previewTemplate(type, mode);
      if (previewSeqRef.current !== seq) return;
      setPreviewBlob(blob);
      setPreviewFileName(fileName);
    } catch (error) {
      if (previewSeqRef.current !== seq) return;
      setPreviewBlob(null);
      setPreviewError(
        error instanceof Error ? error.message : 'Gagal memuat pratinjau file DOCX.'
      );
    } finally {
      if (previewSeqRef.current === seq) {
        setPreviewLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    loadPreview(activeType, previewMode);
  }, [loading, activeType, previewMode, previewRevision, loadPreview]);

  const activeTemplate = useMemo(
    () => templates.find((item) => item.type === activeType) ?? null,
    [templates, activeType]
  );

  const raporMerdekaTemplate = useMemo(
    () => templates.find((item) => item.type === 'rapor') ?? null,
    [templates]
  );

  const filteredGuides = useMemo(() => {
    const items = guides[activeType] || [];
    const q = guideSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.token.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.sample.toLowerCase().includes(q)
    );
  }, [guides, activeType, guideSearch]);

  const handleDownload = async (type: DocxTemplateType) => {
    setBusyType(type);
    try {
      const { blob, fileName } = await api.downloadTemplate(type);
      triggerBlobDownload(blob, fileName);
      onNotify(`Template ${fileName} berhasil diunduh.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunduh template.', true);
    } finally {
      setBusyType(null);
    }
  };

  const handleUpload = async (type: DocxTemplateType, file: File | undefined) => {
    if (!file) return;
    setBusyType(type);
    try {
      const updated = await api.uploadTemplate(type, file, {
        convertPlaceholders,
        applyFonts,
      });
      setTemplates((prev) => prev.map((t) => (t.type === type ? updated : t)));
      setActiveType(type);
      setPreviewRevision((r) => r + 1);
      if (updated.conversionSummary) {
        setLastConversionInfo({
          type,
          ...updated.conversionSummary,
        });
      }
      const convertedCount = updated.conversionSummary?.convertedCount ?? 0;
      const fontMsg = updated.conversionSummary?.fontApplied
        ? ' · Font judul Gosmick Sans & isi Oregano diterapkan'
        : '';
      onNotify(
        `Template ${updated.label} diperbarui (${updated.detectedPlaceholders.length} placeholder, ${convertedCount} tag {{book...}} dikonversi${fontMsg}).`
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunggah template DOCX.', true);
    } finally {
      setBusyType(null);
    }
  };

  const handleReformat = async (type: DocxTemplateType) => {
    setBusyType(type);
    try {
      const updated = await api.reformatTemplate(type, {
        convertPlaceholders,
        applyFonts,
      });
      setTemplates((prev) => prev.map((t) => (t.type === type ? updated : t)));
      setActiveType(type);
      setPreviewRevision((r) => r + 1);
      if (updated.conversionSummary) {
        setLastConversionInfo({
          type,
          ...updated.conversionSummary,
        });
      }
      const convertedCount = updated.conversionSummary?.convertedCount ?? 0;
      onNotify(
        `Template ${updated.label} dirapikan ulang (${convertedCount} tag dikonversi${
          updated.conversionSummary?.fontApplied ? ', font Gosmick Sans & Oregano diterapkan' : ''
        }).`
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal merapikan ulang template DOCX.',
        true
      );
    } finally {
      setBusyType(null);
    }
  };

  const handleReset = async (type: DocxTemplateType) => {
    setBusyType(type);
    try {
      const reset = await api.resetTemplate(type);
      setTemplates((prev) => prev.map((t) => (t.type === type ? reset : t)));
      if (lastConversionInfo?.type === type) {
        setLastConversionInfo(null);
      }
      setActiveType(type);
      setPreviewRevision((r) => r + 1);
      onNotify(
        `${reset.label} dikembalikan ke template bawaan sistem. Pratinjau otomatis diperbarui.`
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mereset template.', true);
    } finally {
      setBusyType(null);
    }
  };

  const handleSyncPmFromMerdeka = async () => {
    setSyncingPm(true);
    try {
      const updated = await api.syncRaporPmFromMerdeka();
      setTemplates((prev) => prev.map((t) => (t.type === 'rapor_pm' ? updated : t)));
      setActiveType('rapor_pm');
      setPreviewRevision((r) => r + 1);
      onNotify(
        'Desain bingkai Rapor Kurikulum Merdeka berhasil disalin & disesuaikan ke Rapor Pembelajaran Mendalam.'
      );
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : 'Gagal menyalin desain dari Rapor Kurikulum Merdeka.',
        true
      );
    } finally {
      setSyncingPm(false);
    }
  };

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      onNotify(`Placeholder ${token} disalin.`);
    } catch {
      onNotify(`Salin manual placeholder: ${token}`);
    }
  };

  const handleDownloadPreview = () => {
    if (!previewBlob) return;
    triggerBlobDownload(previewBlob, previewFileName);
    onNotify(`Hasil pratinjau ${previewFileName} berhasil diunduh.`);
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-8 text-center text-sm text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
        Memuat pengaturan template DOCX...
      </div>
    );
  }

  const isBusy = activeTemplate ? busyType === activeTemplate.type : false;

  return (
    <div className="space-y-5">
      {/* Compact Header & Template Variant Switcher */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Template Dokumen DOCX &amp; Pratinjau
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
              Kelola template Word (<code className="font-mono">.docx</code>) dengan ornamen bingkai
              asli, konversi otomatis tag <code className="font-mono">{'{{book...}}'}</code>,
              serta pratinjau langsung di sebelah kanan.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] p-1.5 sm:inline-flex dark:border-[#2C342F] dark:bg-[#202622]">
            {TEMPLATE_TABS.map((tab) => {
              const info = templates.find((t) => t.type === tab.id);
              const selected = activeType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveType(tab.id)}
                  className={`rounded-lg px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                      : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                  }`}
                >
                  <span>{tab.shortLabel}</span>
                  {info?.source === 'custom' && (
                    <span className="ml-1.5 text-[10px] font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                      · Kustom
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Side-by-Side Workspace: Controls & Dictionary Left (5 cols), Sticky Live Preview Right (7 cols) */}
      <div className="grid gap-6 xl:grid-cols-12 xl:items-start">
        {/* Left Column: Active Template Controls + Dictionary */}
        <div className="space-y-5 xl:col-span-5">
          {activeTemplate && (
            <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                    {activeTemplate.label}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    {activeTemplate.description}
                  </p>
                </div>
                <FileText className="h-5 w-5 shrink-0 text-[#2F6F5E] dark:text-[#57B89E]" />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E4DFD5] pt-3.5 text-xs dark:border-[#2C342F]">
                <div>
                  <dt className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">Sumber Aktif</dt>
                  <dd className="mt-0.5 font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    {activeTemplate.source === 'custom'
                      ? 'Template Kustom'
                      : 'Bawaan Sistem'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">Placeholder Terdeteksi</dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#2F6F5E] dark:text-[#57B89E]">
                    {activeTemplate.detectedPlaceholders.length} tag
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">Nama File &amp; Ukuran</dt>
                  <dd className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
                    {activeTemplate.fileName} · {formatFileSize(activeTemplate.fileSize)}
                  </dd>
                </div>
              </dl>

              {/* Auto Conversion Checkboxes */}
              <div className="mt-4 space-y-2 border-t border-[#E4DFD5] pt-3.5 text-xs dark:border-[#2C342F]">
                <label className="flex cursor-pointer items-start gap-2 text-[#1F2421] dark:text-[#EDF1EE]">
                  <input
                    type="checkbox"
                    checked={convertPlaceholders}
                    onChange={(e) => setConvertPlaceholders(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#E4DFD5] text-[#2F6F5E] accent-[#2F6F5E] focus:ring-[#2F6F5E] dark:border-[#2C342F]"
                  />
                  <span>
                    Otomatis konversi tag <code className="font-mono">{'{{book...}}'}</code> ke
                    kamus aplikasi
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2 text-[#1F2421] dark:text-[#EDF1EE]">
                  <input
                    type="checkbox"
                    checked={applyFonts}
                    onChange={(e) => setApplyFonts(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#E4DFD5] text-[#2F6F5E] accent-[#2F6F5E] focus:ring-[#2F6F5E] dark:border-[#2C342F]"
                  />
                  <span>
                    Atur font Judul <strong>Gosmick Sans</strong>, Isi{' '}
                    <strong>Oregano</strong> &amp; rapikan perataan teks
                  </span>
                </label>
              </div>

              {lastConversionInfo && lastConversionInfo.type === activeTemplate.type && (
                <div className="mt-3.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2.5 text-xs text-[#166534] dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <p className="font-medium tabular-nums">
                    Penyesuaian selesai: {lastConversionInfo.convertedCount} placeholder
                    dikonversi
                    {lastConversionInfo.fontApplied ? ' · Gosmick Sans & Oregano aktif' : ''}
                  </p>
                  {lastConversionInfo.convertedTags.length > 0 && (
                    <p className="mt-1 truncate font-mono text-[11px] text-[#15803D] dark:text-emerald-300">
                      {lastConversionInfo.convertedTags.slice(0, 4).join(' · ')}
                      {lastConversionInfo.convertedTags.length > 4
                        ? ` (+${lastConversionInfo.convertedTags.length - 4})`
                        : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{isBusy ? 'Memproses...' : 'Unggah .docx'}</span>
                  <input
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    disabled={isBusy}
                    onChange={(e) => {
                      const chosen = e.target.files?.[0];
                      e.currentTarget.value = '';
                      handleUpload(activeTemplate.type, chosen);
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => handleDownload(activeTemplate.type)}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  <Download className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span>Unduh Template</span>
                </button>

                {activeTemplate.source === 'custom' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleReformat(activeTemplate.type)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                      <span>Konversi &amp; Rapikan Tata Letak</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReset(activeTemplate.type)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] px-3 py-2 text-xs font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] disabled:opacity-60 dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset Bawaan</span>
                    </button>
                  </>
                )}
              </div>

              {/* Dedicated Sync Helper for Pembelajaran Mendalam */}
              {activeType === 'rapor_pm' && raporMerdekaTemplate?.source === 'custom' && (
                <div className="mt-4 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-3.5 dark:border-[#2C342F] dark:bg-[#202622]">
                  <p className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                    Pakai Desain Bingkai dari Rapor Merdeka
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    Salin otomatis desain bingkai bunga template kustom Anda lalu ubah tajuk ke
                    Fase Fondasi (Pembelajaran Mendalam) &amp; Kokurikuler.
                  </p>
                  <button
                    type="button"
                    onClick={handleSyncPmFromMerdeka}
                    disabled={syncingPm || isBusy}
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#2F6F5E] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:bg-[#2F6F5E]/10 disabled:opacity-60 dark:border-[#57B89E] dark:bg-[#181D1A] dark:text-[#57B89E] dark:hover:bg-[#57B89E]/15"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {syncingPm
                        ? 'Menyalin & Menyesuaikan...'
                        : 'Salin & Adaptasi Desain dari Rapor Merdeka'}
                    </span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Placeholder Dictionary Guide */}
          <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex flex-col gap-3 border-b border-[#E4DFD5] pb-3.5 dark:border-[#2C342F]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                    Kamus Placeholder
                  </h3>
                  <p className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                    Klik salin lalu tempel ke file Word Anda.
                  </p>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                  {filteredGuides.length} item
                </span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C645E] dark:text-[#A3AFA8]" />
                <input
                  type="search"
                  value={guideSearch}
                  onChange={(e) => setGuideSearch(e.target.value)}
                  placeholder="Cari placeholder atau keterangan..."
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] py-1.5 pl-8 pr-3 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>
            </div>

            <div className="mt-3 max-h-[380px] divide-y divide-[#E4DFD5] overflow-y-auto text-xs dark:divide-[#2C342F]">
              {filteredGuides.length === 0 ? (
                <p className="py-6 text-center text-[#5C645E] dark:text-[#A3AFA8]">
                  Tidak ada placeholder yang cocok dengan pencarian.
                </p>
              ) : (
                filteredGuides.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                        {item.token}
                      </p>
                      <p className="truncate text-xs text-[#1F2421] dark:text-[#EDF1EE]">{item.label}</p>
                      <p className="truncate text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">{item.sample}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyToken(item.token)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                    >
                      <Copy className="h-3 w-3 text-[#2F6F5E] dark:text-[#57B89E]" />
                      <span>Salin</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Sticky Side-by-Side Live DOCX Preview */}
        <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 xl:sticky xl:top-4 xl:col-span-7 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E4DFD5] pb-3.5 sm:flex-row sm:items-center dark:border-[#2C342F]">
            <div className="min-w-0">
              <h3 className="truncate font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Pratinjau Langsung · {activeTemplate?.label || 'DOCX'}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                {previewMode === 'sample'
                  ? 'Simulasi hasil isi data sekolah, anak didik & hingga 3 foto CP.'
                  : 'Struktur tag {{placeholder}} asli sebelum digabung data.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-[#E4DFD5] bg-[#F2EFE9] p-1 dark:border-[#2C342F] dark:bg-[#202622]">
                <button
                  type="button"
                  onClick={() => setPreviewMode('sample')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    previewMode === 'sample'
                      ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                      : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                  }`}
                >
                  Data Contoh
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('raw')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    previewMode === 'raw'
                      ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                      : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                  }`}
                >
                  Tag Asli
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPreviewRevision((r) => r + 1)}
                disabled={previewLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E] ${previewLoading ? 'animate-spin' : ''}`}
                />
                <span>Muat Ulang</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPreview}
                disabled={previewLoading || !previewBlob}
                className="inline-flex items-center gap-1 rounded-lg bg-[#2F6F5E] px-2.5 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh</span>
              </button>
            </div>
          </div>

          <div className="mt-4 max-h-[76vh] overflow-y-auto rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] p-2 sm:p-4 dark:border-[#2C342F] dark:bg-[#202622]">
            <DocxPreviewSheet
              docxBlob={previewBlob}
              loading={previewLoading}
              error={previewError}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
