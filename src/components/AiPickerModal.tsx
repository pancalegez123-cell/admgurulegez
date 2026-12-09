import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  KeyRound,
  RefreshCw,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AiProviderType, ConnectionSettingsPublicView } from '../types/paud';

interface AiPickerModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (preferredAiEntryId: string) => void;
  onOpenConnectionSettings?: () => void;
}

const PROVIDER_LABELS: Record<AiProviderType, string> = {
  gemini: 'Google Gemini',
  groq: 'Groq',
  openai: 'OpenAI',
  openai_compatible: 'OpenAI-Kompatibel',
};

export function AiPickerModal({
  open,
  title,
  subtitle,
  confirmLabel = 'Jalankan Asisten AI',
  onClose,
  onConfirm,
  onOpenConnectionSettings,
}: AiPickerModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settings, setSettings] = useState<ConnectionSettingsPublicView | null>(null);
  const [selectedId, setSelectedId] = useState<string>('auto');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setSelectedId('auto');
    setErrorMsg(null);
    setLoading(true);
    api
      .getConnectionSettings()
      .then((res) => {
        if (!active) return;
        setSettings(res);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal memuat daftar kunci AI dari pengaturan.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const entries = settings?.ai?.entries ?? [];
  const serverGeminiAvailable = Boolean(settings?.ai?.serverGeminiAvailable);
  const hasAnyUsableKey =
    entries.some(
      (e) =>
        e.enabled &&
        (e.hasApiKey || (e.provider === 'gemini' && serverGeminiAvailable))
    ) ||
    (Boolean(settings?.ai?.useServerGeminiFallback) && serverGeminiAvailable) ||
    serverGeminiAvailable;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-picker-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[#E4DFD5] bg-[#FFFFFF] shadow-xl sm:rounded-2xl dark:border-[#2C342F] dark:bg-[#181D1A]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E4DFD5] px-5 py-4 dark:border-[#2C342F]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-[#2F6F5E] dark:text-[#57B89E]" />
              <h3
                id="ai-picker-title"
                className="truncate font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]"
              >
                {title}
              </h3>
            </div>
            {subtitle && (
              <p className="mt-1 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan AI"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4DFD5] text-[#5C645E] transition-colors hover:bg-[#FAF8F4] dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#202622]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-8 text-xs text-[#5C645E] dark:border-[#2C342F] dark:bg-[#141816] dark:text-[#A3AFA8]">
              <RefreshCw className="h-4 w-4 animate-spin text-[#2F6F5E]" />
              <span>Memuat daftar penyedia &amp; kunci API AI...</span>
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200">
              {errorMsg}
            </div>
          ) : (
            <>
              {/* Top option: Auto-Failover */}
              <button
                type="button"
                onClick={() => setSelectedId('auto')}
                className={`flex min-h-[56px] w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  selectedId === 'auto'
                    ? 'border-[#2F6F5E] bg-[#2F6F5E]/8 dark:border-[#57B89E] dark:bg-[#2F6F5E]/18'
                    : 'border-[#E4DFD5] bg-[#FAF8F4] hover:border-[#C8C2B6] dark:border-[#2C342F] dark:bg-[#141816] dark:hover:border-[#3A453E]'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  <div
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      selectedId === 'auto'
                        ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white dark:border-[#57B89E] dark:bg-[#57B89E] dark:text-[#111513]'
                        : 'border-[#C8C2B6] bg-white dark:border-[#3A453E] dark:bg-[#181D1A]'
                    }`}
                  >
                    {selectedId === 'auto' && <CheckCircle2 className="h-3 w-3" />}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                      Otomatis (Auto-Failover)
                    </p>
                    <span className="text-[11px] font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                      Disarankan
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    Menggunakan urutan kunci aktif teratas dan berpindah otomatis ke kunci/penyedia lain jika trafik penuh (429/503).
                  </p>
                </div>
              </button>

              {/* Configured user keys */}
              <div className="pt-1">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#5C645E] dark:text-[#A3AFA8]">
                  Pilih Kunci API Tertentu ({entries.length} tersimpan)
                </p>

                {entries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D6D0C4] bg-[#FAF8F4] px-4 py-3 text-xs leading-relaxed text-[#5C645E] dark:border-[#2C342F] dark:bg-[#141816] dark:text-[#A3AFA8]">
                    Belum ada kunci API khusus yang ditambahkan di Pengaturan Koneksi.
                    {serverGeminiAvailable
                      ? ' Mode Otomatis akan memanfaatkan Gemini bawaan server.'
                      : ' Tambahkan kunci API Gemini, Groq, atau OpenAI di Pengaturan Koneksi.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {entries.map((entry, idx) => {
                      const usable =
                        entry.enabled &&
                        (entry.hasApiKey || (entry.provider === 'gemini' && serverGeminiAvailable));
                      const selected = selectedId === entry.id;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          disabled={!usable}
                          onClick={() => setSelectedId(entry.id)}
                          className={`flex min-h-[54px] w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                            !usable
                              ? 'cursor-not-allowed border-[#E4DFD5] bg-[#FAF8F4]/60 opacity-55 dark:border-[#2C342F] dark:bg-[#141816]/60'
                              : selected
                                ? 'border-[#2F6F5E] bg-[#2F6F5E]/8 dark:border-[#57B89E] dark:bg-[#2F6F5E]/18'
                                : 'border-[#E4DFD5] bg-[#FFFFFF] hover:border-[#C8C2B6] dark:border-[#2C342F] dark:bg-[#181D1A] dark:hover:border-[#3A453E]'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            <div
                              className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                                selected
                                  ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white dark:border-[#57B89E] dark:bg-[#57B89E] dark:text-[#111513]'
                                  : 'border-[#C8C2B6] bg-white dark:border-[#3A453E] dark:bg-[#181D1A]'
                              }`}
                            >
                              {selected && <CheckCircle2 className="h-3 w-3" />}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                                #{idx + 1} · {entry.label}
                              </span>
                              <span className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                                {PROVIDER_LABELS[entry.provider]}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Cpu className="h-3 w-3" />
                                {entry.model}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono">
                                <KeyRound className="h-3 w-3" />
                                {entry.hasApiKey
                                  ? entry.apiKeyPreview
                                  : entry.provider === 'gemini' && serverGeminiAvailable
                                    ? 'Kunci Server'
                                    : 'Kunci kosong'}
                              </span>
                              <span>
                                {!entry.enabled
                                  ? 'Nonaktif'
                                  : !usable
                                    ? 'Belum ada kunci'
                                    : 'Siap dipakai'}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Optional server fallback explicit choices */}
              {serverGeminiAvailable && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C645E] dark:text-[#A3AFA8]">
                    Cadangan Server Bawaan
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[
                      {
                        id: '__server_gemini_standard__',
                        label: 'Gemini Server (Standar)',
                        model: 'gemini-4-hydrogen',
                      },
                      {
                        id: '__server_gemini_lite__',
                        label: 'Gemini Server (Ringan)',
                        model: 'gemini-3.1-flash-lite',
                      },
                    ].map((srv) => {
                      const selected = selectedId === srv.id;
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => setSelectedId(srv.id)}
                          className={`flex min-h-[46px] items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                            selected
                              ? 'border-[#2F6F5E] bg-[#2F6F5E]/8 dark:border-[#57B89E] dark:bg-[#2F6F5E]/18'
                              : 'border-[#E4DFD5] bg-[#FAF8F4] hover:border-[#C8C2B6] dark:border-[#2C342F] dark:bg-[#141816] dark:hover:border-[#3A453E]'
                          }`}
                        >
                          <div
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                              selected
                                ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white dark:border-[#57B89E] dark:bg-[#57B89E] dark:text-[#111513]'
                                : 'border-[#C8C2B6] bg-white dark:border-[#3A453E] dark:bg-[#181D1A]'
                            }`}
                          >
                            {selected && <CheckCircle2 className="h-3 w-3" />}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                              {srv.label}
                            </p>
                            <p className="truncate font-mono text-[10px] text-[#5C645E] dark:text-[#A3AFA8]">
                              {srv.model}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DFD5] bg-[#FAF8F4] px-5 py-3.5 dark:border-[#2C342F] dark:bg-[#141816]">
          {onOpenConnectionSettings ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenConnectionSettings();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#202622]"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Kelola API AI</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#5C645E] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:bg-[#202622]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loading || !hasAnyUsableKey}
              onClick={() => onConfirm(selectedId)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[#25594B] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
