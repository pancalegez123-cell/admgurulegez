import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  Archive,
  Download,
  Eye,
  FileArchive,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  FileCategory,
  IntegrationStatus,
  MediaFileRecord,
  Student,
  WorkspaceSnapshot,
} from '../types/paud';
import { api, getAuthHeaders } from '../lib/api';
import { getSampleImageSrc } from '../lib/sampleAssets';
import { MediaThumbnail } from './MediaThumbnail';

type TelegramChannelSummary = NonNullable<IntegrationStatus['telegramChannels']>[number];

interface VaultViewProps {
  workspace: WorkspaceSnapshot;
  telegramConfigured: boolean;
  telegramHasSession?: boolean;
  telegramChannels: TelegramChannelSummary[];
  onFileUploaded: (file: MediaFileRecord) => void;
  onFilesUpdated: (files: MediaFileRecord[]) => void;
  onFilesSynced: (files: MediaFileRecord[]) => void;
  onFileDeleted: (id: string) => void;
  onStatusRefresh?: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CATEGORY_LABELS: Record<FileCategory, string> = {
  hasil_karya: 'Hasil Karya',
  foto_berseri: 'Foto Berseri',
  foto_anak: 'Foto Anak',
  ekspor_modul: 'Ekspor Modul Ajar',
  ekspor_rapor: 'Ekspor Rapor',
  dokumen_pembelajaran: 'Dokumen Pembelajaran',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function VaultView({
  workspace,
  telegramConfigured,
  telegramHasSession = false,
  telegramChannels,
  onFileUploaded,
  onFilesUpdated,
  onFilesSynced,
  onFileDeleted,
  onStatusRefresh,
  onNotify,
}: VaultViewProps) {
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterChannel, setFilterChannel] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size'>('newest');

  const [uploadCategory, setUploadCategory] = useState<FileCategory>('dokumen_pembelajaran');
  const [uploadStudentId, setUploadStudentId] = useState<string>('');
  const [uploadChannelId, setUploadChannelId] = useState<string>('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [exportingBundle, setExportingBundle] = useState(false);
  const [pushingLocal, setPushingLocal] = useState(false);

  // Sync from private channel
  const [syncChannelId, setSyncChannelId] = useState<string>('');
  const [syncing, setSyncing] = useState(false);

  // Preview Modal
  const [previewFile, setPreviewFile] = useState<MediaFileRecord | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewTextContent, setPreviewTextContent] = useState<string | null>(null);

  const studentMap = useMemo(
    () => new Map<string, Student>(workspace.students.map((s) => [s.id, s])),
    [workspace.students]
  );

  // Auto-pick mapped channel for selected upload category
  useEffect(() => {
    if (telegramChannels.length === 0) {
      setUploadChannelId('');
      return;
    }
    const mapped =
      telegramChannels.find((ch) => ch.categories.includes(uploadCategory)) ||
      telegramChannels.find((ch) => ch.isDefault) ||
      telegramChannels[0];
    if (mapped) {
      setUploadChannelId(mapped.id);
    }
  }, [uploadCategory, telegramChannels]);

  useEffect(() => {
    if (telegramChannels.length === 0) {
      setSyncChannelId('');
      return;
    }
    if (!syncChannelId || !telegramChannels.some((c) => c.id === syncChannelId)) {
      const def = telegramChannels.find((c) => c.isDefault) || telegramChannels[0];
      setSyncChannelId(def.id);
    }
  }, [telegramChannels, syncChannelId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: workspace.files.length };
    for (const key of Object.keys(CATEGORY_LABELS)) {
      counts[key] = 0;
    }
    for (const f of workspace.files) {
      counts[f.category] = (counts[f.category] || 0) + 1;
    }
    return counts;
  }, [workspace.files]);

  const pendingLocalFiles = useMemo(
    () =>
      workspace.files.filter(
        (f) =>
          f.storageProvider === 'preview_local' &&
          Boolean(f.localPath && !f.localPath.startsWith('sample:'))
      ),
    [workspace.files]
  );

  const telegramFilesCount = useMemo(
    () => workspace.files.filter((f) => f.storageProvider === 'telegram').length,
    [workspace.files]
  );

  const channelLabelLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of telegramChannels) {
      map.set(ch.chatId, ch.label);
      map.set(ch.id, ch.label);
    }
    return map;
  }, [telegramChannels]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = workspace.files.filter((f) => {
      if (filterCategory !== 'all' && f.category !== filterCategory) return false;
      if (filterChannel === 'preview_local' && f.storageProvider !== 'preview_local') return false;
      if (
        filterChannel !== 'all' &&
        filterChannel !== 'preview_local' &&
        f.telegramChannelId !== filterChannel
      ) {
        return false;
      }
      if (q) {
        const studentName = f.studentId ? studentMap.get(f.studentId)?.fullName || '' : '';
        const chLabel =
          f.telegramChannelLabel ||
          (f.telegramChannelId ? channelLabelLookup.get(f.telegramChannelId) || '' : '');
        const haystack = `${f.fileName} ${f.caption} ${studentName} ${CATEGORY_LABELS[f.category]} ${chLabel}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => (a.caption || a.fileName).localeCompare(b.caption || b.fileName, 'id'));
    } else if (sortBy === 'size') {
      sorted.sort((a, b) => b.fileSize - a.fileSize);
    } else {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  }, [
    workspace.files,
    filterCategory,
    filterChannel,
    searchQuery,
    sortBy,
    studentMap,
    channelLabelLookup,
  ]);

  // Load preview content when modal opens
  useEffect(() => {
    if (!previewFile) return;

    let cancelled = false;
    let createdBlobUrl: string | null = null;
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewBlobUrl(null);
    setPreviewTextContent(null);

    const sampleUrl = getSampleImageSrc(previewFile.localPath);
    if (sampleUrl) {
      setPreviewBlobUrl(sampleUrl);
      setPreviewLoading(false);
      return;
    }

    fetch(`/api/files/${previewFile.id}/download`, {
      headers: getAuthHeaders(),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error((errJson as { error?: string }).error || 'Gagal memuat berkas.');
        }
        const mime = previewFile.mimeType.toLowerCase();
        if (
          mime.includes('text/html') ||
          mime.includes('application/json') ||
          mime.startsWith('text/')
        ) {
          const text = await res.text();
          if (!cancelled) setPreviewTextContent(text);
          return;
        }
        const blob = await res.blob();
        if (cancelled) return;
        createdBlobUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(createdBlobUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(err instanceof Error ? err.message : 'Gagal membuka pratinjau berkas.');
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [previewFile]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const saved = await api.uploadMultipartFile({
        file,
        category: uploadCategory,
        caption: uploadCaption.trim() || file.name,
        studentId: uploadStudentId || null,
        channelId: uploadChannelId || null,
      });
      onFileUploaded(saved);
      setUploadCaption('');
      e.target.value = '';
      onNotify(
        saved.storageProvider === 'telegram'
          ? `Berkas langsung terkirim ke channel Telegram "${saved.telegramChannelLabel || 'Arsip'}".`
          : 'Berkas disimpan sementara di antrean lokal dan akan otomatis terkirim saat Telegram terhubung.'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunggah berkas.', true);
    } finally {
      setUploading(false);
    }
  };

  const handlePushPendingLocal = async () => {
    setPushingLocal(true);
    try {
      const res = await api.pushLocalFilesToTelegram();
      if (res.updatedFiles.length > 0) {
        onFilesUpdated(res.updatedFiles);
      }
      if (res.autoCreatedChannelLabel || res.autoPickedChannelLabel || res.pushedCount > 0) {
        await onStatusRefresh?.();
      }
      if (res.pushedCount > 0 && res.failedCount === 0) {
        onNotify(
          `${res.pushedCount} berkas lokal berhasil dikirim ke channel Telegram${
            res.autoCreatedChannelLabel ? ` ("${res.autoCreatedChannelLabel}")` : ''
          }.`
        );
      } else if (res.pushedCount > 0 && res.failedCount > 0) {
        const firstErr = res.errors[0]?.message;
        onNotify(
          `${res.pushedCount} berkas terkirim ke Telegram, ${res.failedCount} berkas gagal${
            firstErr ? `: ${firstErr}` : '.'
          }`,
          true
        );
      } else if (res.failedCount > 0) {
        onNotify(
          res.errors[0]?.message || 'Gagal mengirim antrean lokal ke channel Telegram.',
          true
        );
      } else {
        onNotify('Semua berkas unggahan sudah tersimpan di channel Telegram.');
      }
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal mengirim antrean lokal ke Telegram.',
        true
      );
    } finally {
      setPushingLocal(false);
    }
  };

  const handleSyncChannel = async () => {
    if (!syncChannelId) return;
    setSyncing(true);
    try {
      const res = await api.syncTelegramChannel({ channelId: syncChannelId, limit: 60 });
      if (res.imported.length > 0) {
        onFilesSynced(res.imported);
        onNotify(
          `Berhasil menyinkronkan ${res.imported.length} berkas baru dari channel privat (${res.skippedCount} sudah terdaftar).`
        );
      } else {
        onNotify(
          `Seluruh ${res.totalScanned} berkas media terbaru di channel sudah tercatat di Brankas.`
        );
      }
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menyinkronkan isi channel privat.',
        true
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleExportFullBundle = async () => {
    setExportingBundle(true);
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const jsonContent = JSON.stringify(workspace, null, 2);
      const saved = await api.archiveTextDocument({
        fileName: `cadangan_administrasi_paud_${dateStr}.json`,
        mimeType: 'application/json',
        textContent: jsonContent,
        category: 'dokumen_pembelajaran',
        caption: `Cadangan Lengkap Data Kelas ${workspace.profile.classGroup} (${dateStr})`,
        channelId: uploadChannelId || null,
      });
      onFileUploaded(saved);
      onNotify(
        saved.storageProvider === 'telegram'
          ? `Paket cadangan administrasi langsung dikirim ke channel Telegram "${saved.telegramChannelLabel || 'Arsip'}".`
          : 'Paket cadangan disimpan di antrean lokal dan akan otomatis dikirim saat Telegram terhubung.'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengekspor cadangan.', true);
    } finally {
      setExportingBundle(false);
    }
  };

  const handleDownload = async (file: MediaFileRecord) => {
    const sampleUrl = getSampleImageSrc(file.localPath);
    if (sampleUrl) {
      const link = document.createElement('a');
      link.href = sampleUrl;
      link.download = file.fileName;
      link.click();
      return;
    }

    try {
      const res = await fetch(`/api/files/${file.id}/download?download=1`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Gagal mengunduh berkas.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunduh berkas.', true);
    }
  };

  const handleDelete = async (file: MediaFileRecord) => {
    try {
      await api.deleteFile(file.id);
      onFileDeleted(file.id);
      if (previewFile?.id === file.id) {
        setPreviewFile(null);
      }
      onNotify(`Berkas ${file.fileName} dihapus dari indeks brankas.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menghapus berkas.', true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Brankas Dokumentasi &amp; Channel Privat Telegram
          </h2>
          <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            {telegramHasSession || telegramConfigured
              ? telegramChannels.length > 0
                ? `Terhubung ke ${telegramChannels.length} channel privat Telegram · Setiap unggahan baru langsung dikirim ke channel`
                : 'Akun Telegram terhubung · Channel arsip utama otomatis disiapkan saat mengunggah'
              : 'Menunggu Koneksi Telegram · Hubungkan akun di Profil & Pengaturan agar semua foto otomatis terkirim ke channel'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportFullBundle}
          disabled={exportingBundle}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#25594B] disabled:opacity-60"
        >
          <Archive className="h-4 w-4" />
          <span>{exportingBundle ? 'Mengekspor...' : 'Arsipkan Cadangan Kelas (JSON)'}</span>
        </button>
      </div>

      {/* Sync Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Tersimpan di Telegram</p>
          <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#2F6F5E] dark:text-[#57B89E]">
            {telegramFilesCount} berkas
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Antrean Lokal Menunggu Kirim</p>
          <p
            className={`mt-1 font-mono text-base font-semibold tabular-nums ${
              pendingLocalFiles.length > 0
                ? 'text-[#C97A2B] dark:text-[#E89D4F]'
                : 'text-[#1F2421] dark:text-[#EDF1EE]'
            }`}
          >
            {pendingLocalFiles.length} berkas
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Channel Privat Arsip</p>
          <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
            {telegramChannels.length} channel
          </p>
        </div>
      </div>

      {/* Pending Local Queue Push Bar */}
      {pendingLocalFiles.length > 0 && (
        <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-5 py-4 dark:border-[#2C342F] dark:bg-[#181D1A] sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#C97A2B] dark:text-[#E89D4F]">
              <span className="font-mono tabular-nums">{pendingLocalFiles.length}</span> foto/berkas
              tersimpan lokal dan belum masuk channel Telegram
            </p>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              {telegramHasSession || telegramConfigured
                ? 'Akun Telegram sudah aktif. Klik tombol di kanan untuk langsung mengirim seluruh antrean lokal ke channel arsip.'
                : 'Setelah Anda menghubungkan akun Telegram di Profil & Pengaturan, seluruh berkas lokal ini otomatis dikirim ke channel privat.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handlePushPendingLocal}
            disabled={pushingLocal || (!telegramHasSession && !telegramConfigured)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#25594B] disabled:opacity-50"
          >
            {pushingLocal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>
              {pushingLocal ? 'Mengirim ke Telegram...' : 'Kirim Semua ke Telegram'}
            </span>
          </button>
        </section>
      )}

      {/* Sync Bar from Private Telegram Channels */}
      {telegramConfigured && telegramChannels.length > 0 && (
        <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-5 py-4 dark:border-[#2C342F] dark:bg-[#181D1A] sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Sinkronisasi Berkas dari Channel Privat Telegram
            </p>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Tarik dan indekskan foto maupun dokumen yang sudah tersimpan di channel privat ke
              dalam aplikasi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={syncChannelId}
              onChange={(e) => setSyncChannelId(e.target.value)}
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            >
              {telegramChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSyncChannel}
              disabled={syncing || !syncChannelId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#57B89E] dark:hover:bg-[#29312C]"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{syncing ? 'Menyinkronkan...' : 'Sinkronisasi Isi Channel'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Upload Box */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
          Unggah Dokumentasi atau Berkas Pembelajaran
        </h3>
        <div
          className={`mt-4 grid gap-4 ${
            telegramChannels.length > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">Kategori Berkas</label>
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as FileCategory)}
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            >
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {telegramChannels.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Channel Privat Tujuan
              </label>
              <select
                value={uploadChannelId}
                onChange={(e) => setUploadChannelId(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              >
                {telegramChannels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Terkait Anak Didik (Opsional)
            </label>
            <select
              value={uploadStudentId}
              onChange={(e) => setUploadStudentId(e.target.value)}
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            >
              <option value="">Umum / Seluruh Kelas</option>
              {workspace.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Keterangan Berkas
            </label>
            <input
              type="text"
              value={uploadCaption}
              onChange={(e) => setUploadCaption(e.target.value)}
              placeholder="Contoh: Lembar kegiatan proyek daun pekan 6"
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>
        </div>

        <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#C7BFA9] bg-[#FAF8F4] px-4 py-4 text-sm font-medium text-[#5C645E] transition-colors hover:border-[#2F6F5E] hover:text-[#1F2421] dark:border-[#3D4741] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:border-[#57B89E] dark:hover:text-[#EDF1EE]">
          <Upload className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
          <span>
            {uploading
              ? 'Sedang mengunggah berkas...'
              : 'Pilih foto, PDF, dokumen Word, atau file pembelajaran untuk diarsipkan (maks. 50 MB)'}
          </span>
          <input
            type="file"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </section>

      {/* Search, Filter & Gallery */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-4 dark:border-[#2C342F] dark:bg-[#181D1A] sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5C645E] dark:text-[#A3AFA8]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama berkas, keterangan, atau nama anak..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] py-2 pr-3 pl-9 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(telegramChannels.length > 0 || pendingLocalFiles.length > 0) && (
              <select
                value={filterChannel}
                onChange={(e) => setFilterChannel(e.target.value)}
                aria-label="Filter channel penyimpanan"
                className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              >
                <option value="all">Semua Sumber / Channel</option>
                {telegramChannels.map((ch) => (
                  <option key={ch.id} value={ch.chatId}>
                    Channel: {ch.label}
                  </option>
                ))}
                <option value="preview_local">Antrean Lokal</option>
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'size')}
              aria-label="Urutkan berkas"
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            >
              <option value="newest">Terbaru</option>
              <option value="name">Nama A–Z</option>
              <option value="size">Ukuran Terbesar</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              filterCategory === 'all'
                ? 'bg-[#2F6F5E] text-white'
                : 'border border-[#E4DFD5] bg-[#FFFFFF] text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]'
            }`}
          >
            Semua (<span className="font-mono tabular-nums">{categoryCounts.all}</span>)
          </button>
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterCategory(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                filterCategory === key
                  ? 'bg-[#2F6F5E] text-white'
                  : 'border border-[#E4DFD5] bg-[#FFFFFF] text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]'
              }`}
            >
              {label} (<span className="font-mono tabular-nums">{categoryCounts[key] || 0}</span>)
            </button>
          ))}
        </div>

        {filteredFiles.length === 0 ? (
          <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-12 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
            <FileArchive className="mx-auto h-8 w-8 text-[#2F6F5E] dark:text-[#57B89E]" />
            <p className="mt-3 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              {searchQuery.trim()
                ? 'Tidak ada berkas yang cocok dengan kata kunci pencarian'
                : 'Belum ada berkas pada kategori ini'}
            </p>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Unggah dokumentasi baru, arsipkan Modul/Rapor, atau gunakan tombol Sinkronisasi Isi
              Channel.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredFiles.map((file) => {
              const student = file.studentId ? studentMap.get(file.studentId) : null;
              const isSample = Boolean(file.localPath?.startsWith('sample:'));
              const channelLabel =
                file.telegramChannelLabel ||
                (file.telegramChannelId ? channelLabelLookup.get(file.telegramChannelId) : null) ||
                'Channel Telegram';

              return (
                <article
                  key={file.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-4 dark:border-[#2C342F] dark:bg-[#181D1A]"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => setPreviewFile(file)}
                      className="block w-full text-left focus:outline-none"
                      aria-label={`Lihat pratinjau ${file.fileName}`}
                    >
                      <MediaThumbnail file={file} className="h-44 w-full" />
                    </button>
                    <p className="mt-3 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                      {CATEGORY_LABELS[file.category]} ·{' '}
                      <span className="font-mono tabular-nums">{formatBytes(file.fileSize)}</span>
                    </p>
                    <p
                      className={`mt-0.5 text-[11px] font-medium ${
                        file.storageProvider === 'telegram'
                          ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                          : isSample
                            ? 'text-[#5C645E] dark:text-[#A3AFA8]'
                            : 'text-[#C97A2B] dark:text-[#E89D4F]'
                      }`}
                    >
                      {file.storageProvider === 'telegram'
                        ? `Tersimpan di Telegram · ${channelLabel}`
                        : isSample
                          ? 'Contoh Bawaan'
                          : 'Antrean Lokal · Menunggu Kirim ke Telegram'}
                    </p>
                    <h4 className="mt-1 line-clamp-2 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      {file.caption || file.fileName}
                    </h4>
                    {student && (
                      <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                        Anak: {student.fullName}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#E4DFD5] pt-3 dark:border-[#2C342F]">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setPreviewFile(file)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F2421] hover:text-[#2F6F5E] hover:underline dark:text-[#EDF1EE] dark:hover:text-[#57B89E]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Lihat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(file)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F6F5E] hover:underline dark:text-[#57B89E]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(file)}
                      className="rounded-md p-1.5 text-[#5C645E] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#A3AFA8] dark:hover:bg-red-950/60 dark:hover:text-[#F87171]"
                      aria-label={`Hapus ${file.fileName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* In-App File Preview Modal */}
      {previewFile && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/60 p-4 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${previewFile.fileName}`}
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-center justify-between gap-4 border-b border-[#E4DFD5] px-5 py-3.5 dark:border-[#2C342F]">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  {previewFile.caption || previewFile.fileName}
                </h3>
                <p className="mt-0.5 truncate text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  {CATEGORY_LABELS[previewFile.category]} · {previewFile.fileName} ·{' '}
                  <span className="font-mono tabular-nums">{formatBytes(previewFile.fileSize)}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(previewFile)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="rounded-lg border border-[#E4DFD5] p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
                  aria-label="Tutup pratinjau"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#FAF8F4] p-5 dark:bg-[#111513]">
              {previewLoading ? (
                <div className="flex h-64 items-center justify-center gap-2 text-sm text-[#5C645E] dark:text-[#A3AFA8]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span>Mengambil berkas dari arsip...</span>
                </div>
              ) : previewError ? (
                <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-6 text-center text-xs text-[#991B1B] dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200">
                  {previewError}
                </div>
              ) : previewFile.mimeType.startsWith('image/') && previewBlobUrl ? (
                <div className="flex justify-center">
                  <img
                    src={previewBlobUrl}
                    alt={previewFile.caption || previewFile.fileName}
                    referrerPolicy="no-referrer"
                    className="max-h-[70vh] rounded-lg border border-[#E4DFD5] object-contain dark:border-[#2C342F]"
                  />
                </div>
              ) : previewFile.mimeType.toLowerCase().includes('text/html') &&
                previewTextContent !== null ? (
                <iframe
                  title={previewFile.fileName}
                  sandbox=""
                  srcDoc={previewTextContent}
                  className="h-[70vh] w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F]"
                />
              ) : previewTextContent !== null ? (
                <pre className="max-h-[70vh] overflow-auto rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] p-4 font-mono text-xs leading-relaxed text-[#1F2421] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]">
                  {previewTextContent}
                </pre>
              ) : previewFile.mimeType.toLowerCase().includes('pdf') && previewBlobUrl ? (
                <iframe
                  title={previewFile.fileName}
                  src={previewBlobUrl}
                  className="h-[70vh] w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F]"
                />
              ) : (
                <div className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] p-10 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
                  <FileArchive className="mx-auto h-8 w-8 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <p className="mt-3 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    {previewFile.fileName}
                  </p>
                  <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    Pratinjau langsung belum tersedia untuk format {previewFile.mimeType}. Klik{' '}
                    <span className="font-medium text-[#2F6F5E] dark:text-[#57B89E]">Unduh</span>{' '}
                    untuk membuka berkas.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
