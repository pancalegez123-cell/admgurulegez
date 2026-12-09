import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Eye,
  EyeOff,
  FolderPlus,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unplug,
} from 'lucide-react';
import type {
  AiFailoverMode,
  AiProviderType,
  AiTestResult,
  ConnectionSettingsPublicView,
  FileCategory,
  SupabaseTestResult,
  TelegramChannelConfig,
  TelegramDialogChannel,
  TelegramMigrationSummary,
  TelegramTestResult,
} from '../types/paud';
import { api } from '../lib/api';

interface ConnectionSettingsPanelProps {
  onStatusRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface AiKeyDraft {
  id: string;
  label: string;
  provider: AiProviderType;
  model: string;
  baseUrl: string;
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyPreview: string;
  apiKeyInput: string;
  clearApiKey: boolean;
}

const CATEGORY_OPTIONS: Array<{ value: FileCategory; label: string }> = [
  { value: 'hasil_karya', label: 'Hasil Karya' },
  { value: 'foto_berseri', label: 'Foto Berseri' },
  { value: 'foto_anak', label: 'Foto Anak' },
  { value: 'ekspor_modul', label: 'Ekspor Modul Ajar' },
  { value: 'ekspor_rapor', label: 'Ekspor Rapor' },
  { value: 'dokumen_pembelajaran', label: 'Dokumen Pembelajaran' },
];

const AI_PROVIDER_OPTIONS: Array<{ value: AiProviderType; label: string }> = [
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'groq', label: 'Groq (Cepat / Bebas Antrean)' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'openai_compatible', label: 'OpenAI Kompatibel (HTTPS)' },
];

const AI_MODEL_PRESETS: Record<AiProviderType, Array<{ value: string; label: string }>> = {
  gemini: [
    { value: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen (Standar / Seimbang)' },
    { value: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite (Ringan / Sepi Trafik)' },
    { value: 'gemini-4-neon', label: 'gemini-4-neon (Pro / Mendalam)' },
  ],
  groq: [
    { value: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile (Akurat)' },
    { value: 'llama-3.1-8b-instant', label: 'llama-3.1-8b-instant (Ringan / Super Cepat)' },
    { value: 'qwen/qwen3-32b', label: 'qwen/qwen3-32b (Alternatif)' },
  ],
  openai: [
    { value: 'gpt-4o-mini', label: 'gpt-4o-mini (Ringan / Hemat)' },
    { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini (Seimbang)' },
    { value: 'gpt-4o', label: 'gpt-4o (Lengkap)' },
  ],
  openai_compatible: [
    { value: 'gpt-4o-mini', label: 'gpt-4o-mini' },
    { value: 'deepseek-chat', label: 'deepseek-chat' },
    { value: 'qwen-plus', label: 'qwen-plus' },
  ],
};

function defaultModelForProvider(provider: AiProviderType): string {
  return AI_MODEL_PRESETS[provider]?.[0]?.value || 'gemini-4-hydrogen';
}

function providerShortTitle(provider: AiProviderType): string {
  if (provider === 'groq') return 'Groq';
  if (provider === 'openai') return 'OpenAI';
  if (provider === 'openai_compatible') return 'Endpoint Kustom';
  return 'Gemini';
}

export function ConnectionSettingsPanel({
  onStatusRefresh,
  onNotify,
}: ConnectionSettingsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<ConnectionSettingsPublicView | null>(null);

  // Supabase Form State
  const [sbUrl, setSbUrl] = useState('');
  const [sbAnonKey, setSbAnonKey] = useState('');
  const [sbServiceKey, setSbServiceKey] = useState('');
  const [savingSb, setSavingSb] = useState(false);
  const [testingSb, setTestingSb] = useState(false);
  const [sbTestResult, setSbTestResult] = useState<SupabaseTestResult | null>(null);

  // Telegram MTProto Credentials & Auth State
  const [tgApiId, setTgApiId] = useState('');
  const [tgApiHash, setTgApiHash] = useState('');
  const [savingTgCreds, setSavingTgCreds] = useState(false);
  const [authMethod, setAuthMethod] = useState<'otp' | 'session'>('otp');

  // OTP Login Flow
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loginToken, setLoginToken] = useState<string | null>(null);
  const [isCodeViaApp, setIsCodeViaApp] = useState(true);
  const [phoneCode, setPhoneCode] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  // String Session Flow
  const [stringSessionInput, setStringSessionInput] = useState('');
  const [connectingSession, setConnectingSession] = useState(false);
  const [disconnectingTg, setDisconnectingTg] = useState(false);
  const [reconnectingTg, setReconnectingTg] = useState(false);
  const [copyingSession, setCopyingSession] = useState(false);
  const [copiedSession, setCopiedSession] = useState(false);

  // Channels State
  const [channels, setChannels] = useState<TelegramChannelConfig[]>([]);
  const [savingChannels, setSavingChannels] = useState(false);
  const [loadingDialogs, setLoadingDialogs] = useState(false);
  const [accountDialogs, setAccountDialogs] = useState<TelegramDialogChannel[] | null>(null);

  // Create Private Channel State
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [newChannelTitle, setNewChannelTitle] = useState('');
  const [newChannelAbout, setNewChannelAbout] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);

  // Test Send per Channel
  const [testingChannelId, setTestingChannelId] = useState<string | null>(null);
  const [channelTestResults, setChannelTestResults] = useState<Record<string, TelegramTestResult>>(
    {}
  );

  // Multi-Provider & Multi-Key AI State
  const [aiFailoverMode, setAiFailoverMode] = useState<AiFailoverMode>('auto');
  const [aiUseServerFallback, setAiUseServerFallback] = useState(true);
  const [aiEntries, setAiEntries] = useState<AiKeyDraft[]>([]);
  const [savingAi, setSavingAi] = useState(false);
  const [testingAiId, setTestingAiId] = useState<string | null>(null);
  const [aiTestResults, setAiTestResults] = useState<Record<string, AiTestResult>>({});
  const [revealedAiKeys, setRevealedAiKeys] = useState<Record<string, boolean>>({});
  const [customModelEditing, setCustomModelEditing] = useState<Record<string, boolean>>({});

  // Batch Paste Multiple API Keys State
  const [showBatchAiPaste, setShowBatchAiPaste] = useState(false);
  const [batchAiProvider, setBatchAiProvider] = useState<AiProviderType>('gemini');
  const [batchAiModel, setBatchAiModel] = useState(defaultModelForProvider('gemini'));
  const [batchAiBaseUrl, setBatchAiBaseUrl] = useState('');
  const [batchAiKeysText, setBatchAiKeysText] = useState('');

  const applySettings = (view: ConnectionSettingsPublicView) => {
    setSettings(view);
    setSbUrl(view.supabase.url);
    setSbAnonKey(view.supabase.anonKey);
    setTgApiId(view.telegram.apiId);
    setChannels(view.telegram.channels);

    setAiFailoverMode(view.ai?.failoverMode ?? 'auto');
    setAiUseServerFallback(view.ai?.useServerGeminiFallback ?? true);
    const nextAiEntries: AiKeyDraft[] = (view.ai?.entries ?? []).map((entry) => ({
      id: entry.id,
      label: entry.label,
      provider: entry.provider,
      model: entry.model,
      baseUrl: entry.baseUrl ?? '',
      enabled: entry.enabled,
      hasApiKey: entry.hasApiKey,
      apiKeyPreview: entry.apiKeyPreview,
      apiKeyInput: '',
      clearApiKey: false,
    }));
    setAiEntries(nextAiEntries);
    const customFlags: Record<string, boolean> = {};
    for (const item of nextAiEntries) {
      const presets = AI_MODEL_PRESETS[item.provider] ?? [];
      if (item.model && !presets.some((p) => p.value === item.model)) {
        customFlags[item.id] = true;
      }
    }
    setCustomModelEditing(customFlags);
  };

  useEffect(() => {
    let active = true;
    api
      .getConnectionSettings()
      .then((view) => {
        if (!active) return;
        applySettings(view);
      })
      .catch((err) => {
        if (active) {
          onNotify(
            err instanceof Error ? err.message : 'Gagal memuat pengaturan koneksi server.',
            true
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onNotify]);

  const handleTestSupabase = async () => {
    setTestingSb(true);
    setSbTestResult(null);
    try {
      const res = await api.testSupabaseSettings({
        url: sbUrl,
        anonKey: sbAnonKey,
        serviceRoleKey: sbServiceKey || undefined,
      });
      setSbTestResult(res);
      onNotify(res.message, !res.ok);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menguji koneksi Supabase.';
      setSbTestResult({
        ok: false,
        authReachable: false,
        databaseReachable: false,
        tablesChecked: [],
        message: msg,
      });
      onNotify(msg, true);
    } finally {
      setTestingSb(false);
    }
  };

  const handleSaveSupabase = async () => {
    setSavingSb(true);
    try {
      const updated = await api.saveSupabaseSettings({
        url: sbUrl,
        anonKey: sbAnonKey,
        serviceRoleKey: sbServiceKey || undefined,
      });
      applySettings(updated);
      setSbServiceKey('');
      await onStatusRefresh();
      onNotify('Pengaturan Supabase berhasil disimpan di server.');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan Supabase.', true);
    } finally {
      setSavingSb(false);
    }
  };

  const handleSaveTgCreds = async () => {
    setSavingTgCreds(true);
    try {
      const updated = await api.saveTelegramApiCredentials({
        apiId: tgApiId,
        apiHash: tgApiHash || undefined,
      });
      applySettings(updated);
      setTgApiHash('');
      onNotify('API ID dan API Hash Telegram disimpan di server.');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menyimpan kredensial Telegram.',
        true
      );
    } finally {
      setSavingTgCreds(false);
    }
  };

  const handleSendOtp = async () => {
    setSendingOtp(true);
    try {
      const res = await api.sendTelegramOtp({
        apiId: tgApiId,
        apiHash: tgApiHash || undefined,
        phoneNumber,
      });
      setLoginToken(res.loginToken);
      setIsCodeViaApp(res.isCodeViaApp);
      setNeedsPassword(false);
      setPhoneCode('');
      setTwoFaPassword('');
      onNotify(
        res.isCodeViaApp
          ? 'Kode OTP telah dikirim ke aplikasi Telegram Anda.'
          : 'Kode OTP telah dikirim ke nomor telepon Anda.'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengirim kode OTP.', true);
    } finally {
      setSendingOtp(false);
    }
  };

  const formatMigrationNotice = (
    baseMessage: string,
    migration?: TelegramMigrationSummary | null
  ): { text: string; isError: boolean } => {
    if (!migration) {
      return { text: baseMessage, isError: false };
    }
    const parts: string[] = [baseMessage];
    if (migration.autoCreatedChannelLabel) {
      parts.push(
        `Channel arsip "${migration.autoCreatedChannelLabel}" otomatis dibuat sebagai tujuan utama.`
      );
    } else if (migration.autoPickedChannelLabel) {
      parts.push(`Channel arsip "${migration.autoPickedChannelLabel}" otomatis dipilih.`);
    }
    if (migration.pushedCount > 0) {
      parts.push(
        `${migration.pushedCount} berkas/foto lokal otomatis terkirim ke channel Telegram.`
      );
    }
    if (migration.failedCount > 0) {
      const firstErr = migration.errors[0]?.message;
      parts.push(
        `${migration.failedCount} berkas lokal gagal terkirim${
          firstErr ? ` (${firstErr})` : ''
        }. Anda dapat mencoba ulang di Brankas Berkas.`
      );
    }
    return {
      text: parts.join(' '),
      isError: migration.failedCount > 0 && migration.pushedCount === 0,
    };
  };

  const handleVerifyOtp = async () => {
    if (!loginToken) return;
    setVerifyingOtp(true);
    try {
      const res = await api.verifyTelegramOtp({
        loginToken,
        phoneCode,
        password: needsPassword ? twoFaPassword : undefined,
      });
      if (res.needsPassword) {
        setNeedsPassword(true);
        onNotify('Akun Anda memakai Verifikasi 2 Langkah. Masukkan kata sandi 2FA.');
        return;
      }
      applySettings(res.settings);
      setLoginToken(null);
      setPhoneCode('');
      setTwoFaPassword('');
      setNeedsPassword(false);
      setTgApiHash('');
      await onStatusRefresh();
      const notice = formatMigrationNotice(
        `Akun Telegram ${res.accountLabel || ''} berhasil terhubung.`,
        res.migration
      );
      onNotify(notice.text, notice.isError);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Verifikasi OTP gagal.', true);
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleConnectStringSession = async () => {
    setConnectingSession(true);
    try {
      const res = await api.connectTelegramStringSession({
        apiId: tgApiId,
        apiHash: tgApiHash || undefined,
        stringSession: stringSessionInput,
      });
      applySettings(res.settings);
      setStringSessionInput('');
      setTgApiHash('');
      await onStatusRefresh();
      const notice = formatMigrationNotice(
        `Sesi Telegram terhubung (${res.accountLabel}).`,
        res.migration
      );
      onNotify(notice.text, notice.isError);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'String Session gagal terhubung.', true);
    } finally {
      setConnectingSession(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    setDisconnectingTg(true);
    try {
      const updated = await api.disconnectTelegramSession();
      applySettings(updated);
      setAccountDialogs(null);
      await onStatusRefresh();
      onNotify('Sesi akun Telegram telah diputuskan.');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal memutuskan sesi Telegram.', true);
    } finally {
      setDisconnectingTg(false);
    }
  };

  const handleReconnectTelegram = async () => {
    setReconnectingTg(true);
    try {
      const res = await api.reconnectTelegramSession();
      if (res.settings) applySettings(res.settings);
      await onStatusRefresh();
      onNotify(res.message, !res.ok);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyegarkan koneksi Telegram.', true);
    } finally {
      setReconnectingTg(false);
    }
  };

  const handleCopyStringSession = async () => {
    setCopyingSession(true);
    try {
      const { stringSession } = await api.exportTelegramStringSession();
      if (!stringSession?.trim()) {
        throw new Error('String Session tidak tersedia.');
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(stringSession);
      } else {
        const ta = document.createElement('textarea');
        ta.value = stringSession;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!copied) {
          throw new Error('Izin clipboard ditolak oleh browser.');
        }
      }
      setCopiedSession(true);
      window.setTimeout(() => setCopiedSession(false), 2500);
      onNotify('String Session berhasil disalin ke clipboard. Simpan di tempat yang aman.');
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : 'Gagal menyalin String Session ke clipboard.',
        true
      );
    } finally {
      setCopyingSession(false);
    }
  };

  const handleLoadDialogs = async () => {
    setLoadingDialogs(true);
    try {
      const res = await api.listTelegramAccountChannels();
      setAccountDialogs(res.channels);
      if (res.channels.length === 0) {
        onNotify('Tidak ditemukan channel pada akun Telegram ini. Anda dapat membuat channel privat baru.');
      }
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal memuat daftar channel akun Telegram.',
        true
      );
    } finally {
      setLoadingDialogs(false);
    }
  };

  const handleAddDialogChannel = (dialog: TelegramDialogChannel) => {
    if (channels.some((c) => c.chatId === dialog.chatId)) {
      onNotify(`Channel "${dialog.title}" sudah ada di daftar arsip.`);
      return;
    }
    const next: TelegramChannelConfig = {
      id: crypto.randomUUID(),
      label: dialog.title,
      chatId: dialog.chatId,
      accessHash: dialog.accessHash,
      categories: [],
      isDefault: channels.length === 0,
    };
    setChannels((prev) => [...prev, next]);
    onNotify(`Channel "${dialog.title}" ditambahkan. Klik Simpan Daftar Channel untuk menerapkan.`);
  };

  const handleCreatePrivateChannel = async () => {
    if (!newChannelTitle.trim()) return;
    setCreatingChannel(true);
    try {
      const res = await api.createTelegramPrivateChannel({
        title: newChannelTitle.trim(),
        about: newChannelAbout.trim(),
        isDefault: channels.length === 0,
      });
      applySettings(res.settings);
      setNewChannelTitle('');
      setNewChannelAbout('');
      setShowCreateChannel(false);
      await onStatusRefresh();
      const notice = formatMigrationNotice(
        `Channel privat "${res.channel.label}" berhasil dibuat dan ditambahkan.`,
        res.migration
      );
      onNotify(notice.text, notice.isError);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal membuat channel privat Telegram.',
        true
      );
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleAddManualChannel = () => {
    setChannels((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        label: `Channel Privat ${prev.length + 1}`,
        chatId: '',
        categories: [],
        isDefault: prev.length === 0,
      },
    ]);
  };

  const handleUpdateChannel = (
    id: string,
    patch: Partial<TelegramChannelConfig>
  ) => {
    setChannels((prev) =>
      prev.map((ch) => {
        if (patch.isDefault) {
          return ch.id === id ? { ...ch, ...patch, isDefault: true } : { ...ch, isDefault: false };
        }
        return ch.id === id ? { ...ch, ...patch } : ch;
      })
    );
  };

  const handleToggleChannelCategory = (id: string, cat: FileCategory) => {
    setChannels((prev) =>
      prev.map((ch) => {
        if (ch.id !== id) return ch;
        const exists = ch.categories.includes(cat);
        return {
          ...ch,
          categories: exists ? ch.categories.filter((c) => c !== cat) : [...ch.categories, cat],
        };
      })
    );
  };

  const handleRemoveChannel = (id: string) => {
    setChannels((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (filtered.length > 0 && !filtered.some((c) => c.isDefault)) {
        filtered[0] = { ...filtered[0], isDefault: true };
      }
      return filtered;
    });
  };

  const handleSaveChannels = async () => {
    const valid = channels.filter((c) => c.chatId.trim());
    if (channels.length > 0 && valid.length === 0) {
      onNotify('Isi ID Channel privat (contoh: -1001234567890) sebelum menyimpan.', true);
      return;
    }
    setSavingChannels(true);
    try {
      const res = await api.saveTelegramChannels(valid);
      applySettings(res.settings);
      await onStatusRefresh();
      const notice = formatMigrationNotice(
        'Daftar channel privat Telegram berhasil disimpan.',
        res.migration
      );
      onNotify(notice.text, notice.isError);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan daftar channel.', true);
    } finally {
      setSavingChannels(false);
    }
  };

  const handleTestChannel = async (ch: TelegramChannelConfig) => {
    if (!ch.chatId.trim()) {
      onNotify('Masukkan ID channel terlebih dahulu sebelum uji kirim.', true);
      return;
    }
    setTestingChannelId(ch.id);
    try {
      const res = await api.testTelegramChannel({
        chatId: ch.chatId.trim(),
        label: ch.label,
      });
      setChannelTestResults((prev) => ({ ...prev, [ch.id]: res }));
      onNotify(res.message, !res.ok);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Uji kirim pesan Telegram gagal.';
      setChannelTestResults((prev) => ({ ...prev, [ch.id]: { ok: false, message: msg } }));
      onNotify(msg, true);
    } finally {
      setTestingChannelId(null);
    }
  };

  const handleAddAiEntry = () => {
    const id = crypto.randomUUID();
    const sameProviderCount = aiEntries.filter((e) => e.provider === 'gemini').length + 1;
    setAiEntries((prev) => [
      ...prev,
      {
        id,
        label: `Gemini Kunci #${sameProviderCount}`,
        provider: 'gemini',
        model: defaultModelForProvider('gemini'),
        baseUrl: '',
        enabled: true,
        hasApiKey: false,
        apiKeyPreview: '',
        apiKeyInput: '',
        clearApiKey: false,
      },
    ]);
  };

  const handleUpdateAiEntry = (id: string, patch: Partial<AiKeyDraft>) => {
    setAiEntries((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextProvider = patch.provider ?? item.provider;
        const providerChanged = patch.provider && patch.provider !== item.provider;
        const nextModel =
          patch.model !== undefined
            ? patch.model
            : providerChanged
              ? defaultModelForProvider(nextProvider)
              : item.model;
        return {
          ...item,
          ...patch,
          provider: nextProvider,
          model: nextModel,
        };
      })
    );
  };

  const handleMoveAiEntry = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= aiEntries.length) return;
    setAiEntries((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveAiEntry = (id: string) => {
    setAiEntries((prev) => prev.filter((item) => item.id !== id));
    setAiTestResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleApplyBatchAiKeys = () => {
    const rawTokens = batchAiKeysText
      .split(/[\n,;]+/g)
      .map((item) => item.trim())
      .filter(Boolean);

    if (rawTokens.length === 0) {
      onNotify('Tempelkan minimal 1 API key AI (pisahkan tiap kunci dengan baris baru).', true);
      return;
    }

    if (batchAiProvider === 'openai_compatible' && !batchAiBaseUrl.trim()) {
      onNotify('Isi Base URL HTTPS untuk provider OpenAI Kompatibel terlebih dahulu.', true);
      return;
    }

    const existingInputs = new Set(
      aiEntries.map((item) => item.apiKeyInput.trim()).filter(Boolean)
    );
    const seenBatch = new Set<string>();
    const uniqueKeys: string[] = [];

    for (const key of rawTokens) {
      if (seenBatch.has(key) || existingInputs.has(key)) continue;
      seenBatch.add(key);
      uniqueKeys.push(key);
    }

    if (uniqueKeys.length === 0) {
      onNotify('Semua API key yang ditempel sudah ada di daftar draft.', true);
      return;
    }

    const baseCount = aiEntries.filter((e) => e.provider === batchAiProvider).length;
    const providerTitle = providerShortTitle(batchAiProvider);
    const cleanModel = batchAiModel.trim() || defaultModelForProvider(batchAiProvider);
    const cleanBaseUrl =
      batchAiProvider === 'openai_compatible' ? batchAiBaseUrl.trim() : '';

    const newDrafts: AiKeyDraft[] = uniqueKeys.map((key, idx) => ({
      id: crypto.randomUUID(),
      label: `${providerTitle} Kunci #${baseCount + idx + 1}`,
      provider: batchAiProvider,
      model: cleanModel,
      baseUrl: cleanBaseUrl,
      enabled: true,
      hasApiKey: false,
      apiKeyPreview: '',
      apiKeyInput: key,
      clearApiKey: false,
    }));

    const presets = AI_MODEL_PRESETS[batchAiProvider] ?? [];
    if (cleanModel && !presets.some((p) => p.value === cleanModel)) {
      setCustomModelEditing((prev) => {
        const next = { ...prev };
        for (const item of newDrafts) {
          next[item.id] = true;
        }
        return next;
      });
    }

    setAiEntries((prev) => [...prev, ...newDrafts]);
    setBatchAiKeysText('');
    setShowBatchAiPaste(false);
    onNotify(
      `${newDrafts.length} kunci ${providerTitle} ditambahkan ke daftar. Klik Simpan Pengaturan AI untuk mengaktifkan & menyinkronkan ke Supabase.`
    );
  };

  const handleTestAiEntry = async (entry: AiKeyDraft) => {
    setTestingAiId(entry.id);
    try {
      const res = await api.testAiProvider({
        id: entry.hasApiKey ? entry.id : undefined,
        label: entry.label,
        provider: entry.provider,
        model: entry.model,
        baseUrl: entry.provider === 'openai_compatible' ? entry.baseUrl : undefined,
        apiKey: entry.apiKeyInput.trim() || undefined,
      });
      setAiTestResults((prev) => ({ ...prev, [entry.id]: res }));
      onNotify(res.message, !res.ok);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menguji koneksi API AI.';
      setAiTestResults((prev) => ({
        ...prev,
        [entry.id]: {
          ok: false,
          provider: entry.provider,
          model: entry.model,
          latencyMs: 0,
          message: msg,
        },
      }));
      onNotify(msg, true);
    } finally {
      setTestingAiId(null);
    }
  };

  const handleSaveAiSettings = async () => {
    for (const item of aiEntries) {
      if (item.provider === 'openai_compatible' && !item.baseUrl.trim()) {
        onNotify(
          `Base URL HTTPS wajib diisi untuk kunci "${item.label || 'OpenAI Kompatibel'}".`,
          true
        );
        return;
      }
      const hasEffectiveKey = Boolean(
        item.apiKeyInput.trim() || (!item.clearApiKey && item.hasApiKey)
      );
      if (item.enabled && !hasEffectiveKey) {
        onNotify(
          `API Key untuk "${item.label || providerShortTitle(item.provider)}" masih kosong. Isi kunci atau nonaktifkan entri tersebut.`,
          true
        );
        return;
      }
    }

    setSavingAi(true);
    try {
      const updated = await api.saveAiSettings({
        failoverMode: aiFailoverMode,
        useServerGeminiFallback: aiUseServerFallback,
        entries: aiEntries.map((item) => ({
          id: item.id,
          label: item.label.trim() || providerShortTitle(item.provider),
          provider: item.provider,
          model: item.model.trim() || defaultModelForProvider(item.provider),
          ...(item.provider === 'openai_compatible' && item.baseUrl.trim()
            ? { baseUrl: item.baseUrl.trim() }
            : {}),
          enabled: item.enabled,
          ...(item.apiKeyInput.trim() ? { apiKey: item.apiKeyInput.trim() } : {}),
          ...(item.clearApiKey ? { clearApiKey: true } : {}),
        })),
      });
      applySettings(updated);
      await onStatusRefresh();
      const cloudSaved = updated.ai.backupStatus?.storageMode === 'supabase';
      onNotify(
        cloudSaved
          ? 'Pengaturan API AI disimpan di server dan dicadangkan terenkripsi ke Supabase.'
          : 'Pengaturan API AI berhasil disimpan di server.'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan pengaturan API AI.', true);
    } finally {
      setSavingAi(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-8 text-center text-sm text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
        Memuat konfigurasi koneksi server...
      </div>
    );
  }

  const activeAiKeysCount = aiEntries.filter(
    (entry) => entry.enabled && Boolean(entry.apiKeyInput.trim() || (!entry.clearApiKey && entry.hasApiKey))
  ).length;
  const totalAiReadyCount =
    activeAiKeysCount + (aiUseServerFallback && settings.ai?.serverGeminiAvailable ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Compact Connection Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Database Supabase</p>
          <p
            className={`mt-1 text-sm font-semibold ${
              settings.supabase.source !== 'none'
                ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                : 'text-[#C97A2B] dark:text-[#E89D4F]'
            }`}
          >
            {settings.supabase.source !== 'none' ? 'Terhubung' : 'Mode Preview Lokal'}
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Akun Telegram</p>
          <p
            className={`mt-1 truncate text-sm font-semibold ${
              settings.telegram.hasSession
                ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                : 'text-[#C97A2B] dark:text-[#E89D4F]'
            }`}
          >
            {settings.telegram.hasSession
              ? settings.telegram.accountLabel || 'Sesi Terhubung'
              : 'Belum Login'}
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Channel Privat Arsip</p>
          <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
            {channels.length} terdaftar
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-3 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">Mesin AI &amp; Cadangan</p>
          <p
            className={`mt-1 truncate text-sm font-semibold tabular-nums ${
              totalAiReadyCount > 0
                ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                : 'text-[#C97A2B] dark:text-[#E89D4F]'
            }`}
          >
            {activeAiKeysCount > 0
              ? `${activeAiKeysCount} kunci · ${aiFailoverMode === 'auto' ? 'Auto Pindah' : 'Utama Saja'}`
              : settings.ai?.serverGeminiAvailable && aiUseServerFallback
                ? 'Gemini Server Aktif'
                : 'Belum Dikonfigurasi'}
          </p>
        </div>
      </div>

      {/* Section 1: Supabase Database & Auth */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-2 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F] sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Kredensial Database &amp; Auth Supabase
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Pengaturan disimpan aman di server dan langsung aktif tanpa mengubah file kode.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0">
            {settings.supabase.source !== 'none' ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
                <span className="text-[#2F6F5E] dark:text-[#57B89E]">
                  {settings.supabase.source === 'config'
                    ? 'Aktif via Pengaturan Server'
                    : 'Aktif via Environment Server'}
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span className="text-[#C97A2B] dark:text-[#E89D4F]">Mode Preview Lokal</span>
              </>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Supabase Project URL
            </label>
            <input
              type="url"
              value={sbUrl}
              onChange={(e) => setSbUrl(e.target.value)}
              placeholder="https://namaproyek.supabase.co"
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Anon / Publishable Key
            </label>
            <input
              type="text"
              value={sbAnonKey}
              onChange={(e) => setSbAnonKey(e.target.value)}
              placeholder="sb_publishable_... atau eyJ..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Service Role / Secret Key (Server)
            </label>
            <input
              type="password"
              value={sbServiceKey}
              onChange={(e) => setSbServiceKey(e.target.value)}
              placeholder={
                settings.supabase.hasServiceRoleKey
                  ? `Tersimpan (${settings.supabase.serviceRolePreview}) · Kosongkan jika tetap`
                  : 'Opsional · Masukkan kunci rahasia server'
              }
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
          <button
            type="button"
            onClick={handleTestSupabase}
            disabled={testingSb}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            {testingSb ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
            )}
            <span>{testingSb ? 'Menguji Koneksi...' : 'Tes Koneksi Supabase'}</span>
          </button>

          <button
            type="button"
            onClick={handleSaveSupabase}
            disabled={savingSb}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#25594B] disabled:opacity-60"
          >
            <span>{savingSb ? 'Menyimpan...' : 'Simpan Koneksi Supabase'}</span>
          </button>
        </div>

        {sbTestResult && (
          <div
            className={`mt-4 rounded-lg border px-4 py-3 text-xs ${
              sbTestResult.ok
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534] dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200'
            }`}
          >
            <p className="font-semibold">{sbTestResult.message}</p>
            {sbTestResult.tablesChecked.length > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px] sm:grid-cols-4">
                {sbTestResult.tablesChecked.map((tbl) => (
                  <div key={tbl.name} className="flex items-center gap-1.5">
                    <span>{tbl.exists ? '✓' : '✕'}</span>
                    <span className="truncate">{tbl.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Telegram MTProto (API ID & API Hash) */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-2 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F] sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Koneksi Akun Telegram (API ID &amp; API Hash)
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Terhubung langsung ke Telegram Client API tanpa bot melalui kredensial dari{' '}
              <span className="font-mono text-[#1F2421] dark:text-[#EDF1EE]">my.telegram.org</span> untuk mengakses
              channel privat Anda.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0">
            {settings.telegram.hasSession ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
                <span className="text-[#2F6F5E] dark:text-[#57B89E]">
                  {settings.telegram.accountLabel || 'Sesi Terhubung'}
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span className="text-[#C97A2B] dark:text-[#E89D4F]">Belum Login Telegram</span>
              </>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              API ID (Angka)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={tgApiId}
              onChange={(e) => setTgApiId(e.target.value)}
              placeholder="Contoh: 24581920"
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">API Hash</label>
            <input
              type="password"
              value={tgApiHash}
              onChange={(e) => setTgApiHash(e.target.value)}
              placeholder={
                settings.telegram.hasApiHash
                  ? `Tersimpan (${settings.telegram.apiHashPreview}) · Kosongkan jika tetap`
                  : '32 karakter hash dari my.telegram.org'
              }
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
            />
          </div>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={handleSaveTgCreds}
            disabled={savingTgCreds}
            className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
          >
            {savingTgCreds ? 'Menyimpan...' : 'Simpan API ID & Hash'}
          </button>
        </div>

        {settings.telegram.hasSession ? (
          <div className="mt-5 flex flex-col justify-between gap-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-3.5 dark:border-[#2C342F] dark:bg-[#202622] sm:flex-row sm:items-center">
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Akun Aktif: {settings.telegram.accountLabel || 'Telegram Terhubung'}
              </p>
              <p className="font-mono text-[#5C645E] dark:text-[#A3AFA8]">
                Sesi Server: {settings.telegram.sessionPreview}
              </p>
              {settings.telegram.backupStatus && (
                <p
                  className={`flex items-center gap-1.5 text-[11px] ${
                    settings.telegram.backupStatus.storageMode === 'supabase' &&
                    settings.telegram.backupStatus.hasCloudSession
                      ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                      : settings.telegram.backupStatus.storageMode === 'missing_column'
                        ? 'text-[#C97A2B] dark:text-[#E89D4F]'
                        : 'text-[#5C645E] dark:text-[#A3AFA8]'
                  }`}
                >
                  <Cloud className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {settings.telegram.backupStatus.storageMode === 'supabase' &&
                    settings.telegram.backupStatus.hasCloudSession
                      ? 'Cadangan sesi & daftar channel otomatis tersimpan di akun Supabase Anda.'
                      : settings.telegram.backupStatus.message ||
                        'Cadangan cloud Supabase belum aktif.'}
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyStringSession}
                disabled={copyingSession || disconnectingTg || reconnectingTg}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                {copyingSession ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : copiedSession ? (
                  <Check className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                )}
                <span>
                  {copyingSession
                    ? 'Menyalin...'
                    : copiedSession
                      ? 'String Session Tersalin'
                      : 'Salin String Session'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleReconnectTelegram}
                disabled={reconnectingTg || disconnectingTg || copyingSession}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F6F5E] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#2F6F5E] whitespace-nowrap shrink-0 hover:bg-[#EAF2EF] disabled:opacity-60 dark:border-[#57B89E]/60 dark:bg-[#181D1A] dark:text-[#57B89E] dark:hover:bg-[#1D2D27]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reconnectingTg ? 'animate-spin' : ''}`} />
                <span>{reconnectingTg ? 'Menyegarkan...' : 'Segarkan Koneksi'}</span>
              </button>
              <button
                type="button"
                onClick={handleDisconnectTelegram}
                disabled={disconnectingTg || reconnectingTg || copyingSession}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#B91C1C] whitespace-nowrap shrink-0 hover:bg-[#FEF2F2] disabled:opacity-60 dark:border-red-800/70 dark:bg-[#181D1A] dark:text-[#F87171] dark:hover:bg-red-950/60"
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>{disconnectingTg ? 'Memutuskan...' : 'Putuskan Sesi'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 border-t border-[#E4DFD5] pt-5 dark:border-[#2C342F]">
            <div className="inline-flex rounded-lg bg-[#F2EFE9] p-1 dark:bg-[#202622]">
              <button
                type="button"
                onClick={() => setAuthMethod('otp')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  authMethod === 'otp'
                    ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Login Nomor HP &amp; OTP
              </button>
              <button
                type="button"
                onClick={() => setAuthMethod('session')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  authMethod === 'session'
                    ? 'bg-[#FFFFFF] text-[#1F2421] shadow-xs dark:bg-[#181D1A] dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Tempel String Session
              </button>
            </div>

            {authMethod === 'otp' ? (
              <div className="mt-4 space-y-4">
                {!loginToken ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Nomor Telepon Akun Telegram (dengan kode negara)
                      </label>
                      <input
                        type="tel"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="+6281234567890"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      disabled={sendingOtp}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#25594B] disabled:opacity-60"
                    >
                      {sendingOtp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{sendingOtp ? 'Mengirim Kode...' : 'Kirim Kode OTP'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-4 dark:border-[#2C342F] dark:bg-[#202622]">
                    <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                      {isCodeViaApp
                        ? `Kode OTP telah dikirim ke aplikasi Telegram untuk nomor ${phoneNumber}.`
                        : `Kode OTP telah dikirim via SMS ke nomor ${phoneNumber}.`}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                          Kode OTP Telegram
                        </label>
                        <input
                          type="text"
                          value={phoneCode}
                          onChange={(e) => setPhoneCode(e.target.value)}
                          placeholder="Contoh: 58291"
                          className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 font-mono text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                        />
                      </div>
                      {needsPassword && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                            Kata Sandi Verifikasi 2 Langkah (2FA)
                          </label>
                          <input
                            type="password"
                            value={twoFaPassword}
                            onChange={(e) => setTwoFaPassword(e.target.value)}
                            placeholder="Masukkan password 2FA akun Anda"
                            className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleVerifyOtp}
                        disabled={verifyingOtp || !phoneCode.trim()}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
                      >
                        {verifyingOtp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{verifyingOtp ? 'Memverifikasi...' : 'Verifikasi & Hubungkan'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLoginToken(null);
                          setNeedsPassword(false);
                          setPhoneCode('');
                          setTwoFaPassword('');
                        }}
                        className="text-xs font-medium text-[#5C645E] hover:text-[#1F2421] hover:underline dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
                      >
                        Ganti nomor / kirim ulang
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {(!tgApiId.trim() || (!settings.telegram.hasApiHash && !tgApiHash.trim())) && (
                  <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E] dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                    Pastikan <span className="font-semibold">API ID</span> dan{' '}
                    <span className="font-semibold">API Hash</span> pada kolom di atas sudah terisi
                    sebelum menghubungkan String Session.
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    String Session GramJS / Telegram
                  </label>
                  <textarea
                    rows={3}
                    value={stringSessionInput}
                    onChange={(e) => setStringSessionInput(e.target.value)}
                    placeholder="Tempelkan String Session akun Telegram Anda di sini..."
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                  />
                  <p className="mt-1 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                    Setelah terhubung, String Session otomatis dicadangkan terenkripsi ke akun
                    Supabase dan langsung tersambung ulang saat server dimulai ulang.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleConnectStringSession}
                  disabled={connectingSession || !stringSessionInput.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
                >
                  {connectingSession && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {connectingSession ? 'Menghubungkan...' : 'Hubungkan dengan String Session'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 3: Private Telegram Channels Manager */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F] sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Channel Privat Penyimpanan Arsip
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Daftarkan satu atau beberapa channel privat beserta kategori berkas yang diarahkan ke
              masing-masing channel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {settings.telegram.hasSession && (
              <>
                <button
                  type="button"
                  onClick={handleLoadDialogs}
                  disabled={loadingDialogs}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  {loadingDialogs ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                  )}
                  <span>Muat Daftar Channel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateChannel((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span>Buat Channel Privat Baru</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleAddManualChannel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <Plus className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Tambah Manual</span>
            </button>
          </div>
        </div>

        {/* Create Private Channel Inline Form */}
        {showCreateChannel && settings.telegram.hasSession && (
          <div className="mt-4 space-y-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-4 dark:border-[#2C342F] dark:bg-[#202622]">
            <h4 className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Buat Channel Privat Telegram Baru
            </h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Nama Channel Privat
                </label>
                <input
                  type="text"
                  value={newChannelTitle}
                  onChange={(e) => setNewChannelTitle(e.target.value)}
                  placeholder="Contoh: Arsip TK Harapan Bunda 2026"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Keterangan Channel (Opsional)
                </label>
                <input
                  type="text"
                  value={newChannelAbout}
                  onChange={(e) => setNewChannelAbout(e.target.value)}
                  placeholder="Arsip privat foto karya, modul, dan rapor"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCreatePrivateChannel}
                disabled={creatingChannel || !newChannelTitle.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
              >
                {creatingChannel && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{creatingChannel ? 'Membuat Channel...' : 'Buat & Simpan Channel'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCreateChannel(false)}
                className="text-xs font-medium text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {/* Discovered Channels Picker */}
        {accountDialogs && accountDialogs.length > 0 && (
          <div className="mt-4 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-4 dark:border-[#2C342F] dark:bg-[#202622]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Channel Tersedia di Akun Telegram Anda ({accountDialogs.length})
              </p>
              <button
                type="button"
                onClick={() => setAccountDialogs(null)}
                className="text-xs text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
              >
                Tutup daftar
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] dark:divide-[#2C342F] dark:border-[#2C342F]">
              {accountDialogs.map((dialog) => {
                const alreadyAdded = channels.some((c) => c.chatId === dialog.chatId);
                return (
                  <div
                    key={dialog.chatId}
                    className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">{dialog.title}</p>
                      <p className="font-mono text-[11px] text-[#5C645E] tabular-nums dark:text-[#A3AFA8]">
                        {dialog.chatId} · {dialog.isPrivate ? 'Channel Privat' : 'Channel Publik'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddDialogChannel(dialog)}
                      disabled={alreadyAdded}
                      className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#57B89E] dark:hover:bg-[#29312C]"
                    >
                      {alreadyAdded ? 'Sudah Terdaftar' : 'Tambahkan ke Arsip'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Configured Channels List */}
        {channels.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-[#C7BFA9] bg-[#FAF8F4] p-6 text-center text-xs text-[#5C645E] dark:border-[#3D4741] dark:bg-[#202622] dark:text-[#A3AFA8]">
            Belum ada channel privat yang didaftarkan. Saat akun Telegram dihubungkan, sistem akan
            otomatis membuat atau memilih channel{' '}
            <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">Arsip Buku Kerja PAUD</span> sebagai tujuan
            utama, atau Anda dapat memilih manual lewat{' '}
            <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">Muat Daftar Channel</span> dan{' '}
            <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">Buat Channel Privat Baru</span>.
          </div>
        ) : (
          <div className="mt-5 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] dark:divide-[#2C342F] dark:border-[#2C342F]">
            {channels.map((ch) => {
              const testRes = channelTestResults[ch.id];
              return (
                <div key={ch.id} className="space-y-3 py-4">
                  <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Nama Label Channel
                      </label>
                      <input
                        type="text"
                        value={ch.label}
                        onChange={(e) => handleUpdateChannel(ch.id, { label: e.target.value })}
                        placeholder="Mis. Arsip Foto Karya"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        ID Channel Privat (-100...)
                      </label>
                      <input
                        type="text"
                        value={ch.chatId}
                        onChange={(e) => handleUpdateChannel(ch.id, { chatId: e.target.value })}
                        placeholder="-1001234567890"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-4 sm:justify-end">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-2 text-xs text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]">
                        <input
                          type="radio"
                          name="defaultTelegramChannel"
                          checked={ch.isDefault}
                          onChange={() => handleUpdateChannel(ch.id, { isDefault: true })}
                          className="accent-[#2F6F5E]"
                        />
                        <span className="whitespace-nowrap">Utama</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleTestChannel(ch)}
                        disabled={testingChannelId === ch.id || !settings.telegram.hasSession}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#57B89E] dark:hover:bg-[#29312C]"
                      >
                        {testingChannelId === ch.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>Uji Kirim</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveChannel(ch.id)}
                        className="rounded-lg p-2 text-[#5C645E] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#A3AFA8] dark:hover:bg-red-950/60 dark:hover:text-[#F87171]"
                        aria-label={`Hapus channel ${ch.label}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                      Kategori berkas otomatis untuk channel ini (kosongkan jika menampung semua kategori):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {CATEGORY_OPTIONS.map((opt) => {
                        const checked = ch.categories.includes(opt.value);
                        return (
                          <label
                            key={opt.value}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                              checked
                                ? 'border-[#2F6F5E] bg-[#2F6F5E]/10 font-medium text-[#2F6F5E] dark:border-[#57B89E] dark:bg-[#57B89E]/15 dark:text-[#57B89E]'
                                : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleChannelCategory(ch.id, opt.value)}
                              className="accent-[#2F6F5E]"
                            />
                            <span className="whitespace-nowrap">{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {testRes && (
                    <p
                      className={`text-xs ${
                        testRes.ok
                          ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                          : 'text-[#B91C1C] dark:text-[#F87171]'
                      }`}
                    >
                      {testRes.message}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {channels.length > 0 && (
          <div className="mt-4 flex justify-end border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <button
              type="button"
              onClick={handleSaveChannels}
              disabled={savingChannels}
              className="rounded-lg bg-[#2F6F5E] px-5 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
            >
              {savingChannels ? 'Menyimpan...' : 'Simpan Daftar Channel'}
            </button>
          </div>
        )}
      </section>

      {/* Section 4: Multi-Provider & Multi-Key AI Manager */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F] sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Mesin AI &amp; Manajemen Multi-API Key (Tersimpan di Supabase)
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Daftarkan beberapa API key dari penyedia yang sama (misal beberapa akun Gemini/Groq)
              atau penyedia berbeda, serta pilih model yang lebih ringan agar tetap lancar saat trafik
              padat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBatchAiPaste((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <Copy className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Tempel Banyak Kunci</span>
            </button>
            <button
              type="button"
              onClick={handleAddAiEntry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F6F5E] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:bg-[#EAF2EF] dark:border-[#57B89E]/70 dark:bg-[#181D1A] dark:text-[#57B89E] dark:hover:bg-[#1D2D27]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Kunci AI</span>
            </button>
          </div>
        </div>

        {/* Failover Mode & Server Fallback Controls */}
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-4 dark:border-[#2C342F] dark:bg-[#202622] lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Strategi Pemilihan API saat Trafik Penuh / Limit (429 / Sibuk)
            </p>
            <div className="mt-2 inline-flex flex-wrap rounded-lg bg-[#EAE5DC] p-1 dark:bg-[#181D1A]">
              <button
                type="button"
                onClick={() => setAiFailoverMode('auto')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  aiFailoverMode === 'auto'
                    ? 'bg-[#FFFFFF] text-[#2F6F5E] shadow-xs dark:bg-[#202622] dark:text-[#57B89E]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Pindah Otomatis Sesuai Urutan (Disarankan)
              </button>
              <button
                type="button"
                onClick={() => setAiFailoverMode('primary_only')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  aiFailoverMode === 'primary_only'
                    ? 'bg-[#FFFFFF] text-[#2F6F5E] shadow-xs dark:bg-[#202622] dark:text-[#57B89E]'
                    : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                }`}
              >
                Gunakan Kunci #1 Saja
              </button>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-start gap-2 text-xs text-[#1F2421] dark:text-[#EDF1EE]">
            <input
              type="checkbox"
              checked={aiUseServerFallback}
              onChange={(e) => setAiUseServerFallback(e.target.checked)}
              className="mt-0.5 accent-[#2F6F5E]"
            />
            <span>
              Gunakan kunci Gemini bawaan server sebagai cadangan terakhir{' '}
              <span className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                ({settings.ai?.serverGeminiAvailable ? 'Tersedia di server' : 'Belum disetel di env'})
              </span>
            </span>
          </label>
        </div>

        {/* Batch Paste Multiple Keys Panel */}
        {showBatchAiPaste && (
          <div className="mt-4 space-y-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-4 dark:border-[#2C342F] dark:bg-[#202622]">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Tempel Banyak API Key Sekaligus (Satu Penyedia atau Multi-Akun)
              </h4>
              <button
                type="button"
                onClick={() => setShowBatchAiPaste(false)}
                className="text-xs text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
              >
                Tutup
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Provider AI
                </label>
                <select
                  value={batchAiProvider}
                  onChange={(e) => {
                    const nextProv = e.target.value as AiProviderType;
                    setBatchAiProvider(nextProv);
                    setBatchAiModel(defaultModelForProvider(nextProv));
                  }}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
                >
                  {AI_PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Model untuk Semua Kunci Ini
                </label>
                <input
                  type="text"
                  list={`batch-models-${batchAiProvider}`}
                  value={batchAiModel}
                  onChange={(e) => setBatchAiModel(e.target.value)}
                  placeholder={defaultModelForProvider(batchAiProvider)}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
                />
                <datalist id={`batch-models-${batchAiProvider}`}>
                  {(AI_MODEL_PRESETS[batchAiProvider] ?? []).map((preset) => (
                    <option key={preset.value} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </datalist>
              </div>
              {batchAiProvider === 'openai_compatible' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Base URL Endpoint (HTTPS)
                  </label>
                  <input
                    type="url"
                    value={batchAiBaseUrl}
                    onChange={(e) => setBatchAiBaseUrl(e.target.value)}
                    placeholder="https://api.deepseek.com/v1"
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Daftar API Key (1 kunci per baris, atau pisahkan dengan koma)
              </label>
              <textarea
                rows={4}
                value={batchAiKeysText}
                onChange={(e) => setBatchAiKeysText(e.target.value)}
                placeholder={'AIzaSyA...\nAIzaSyB...\nAIzaSyC...'}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleApplyBatchAiKeys}
                className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
              >
                Tambahkan ke Daftar
              </button>
            </div>
          </div>
        )}

        {/* Priority-Ordered AI Keys List */}
        {aiEntries.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-[#C7BFA9] bg-[#FAF8F4] p-6 text-center text-xs text-[#5C645E] dark:border-[#3D4741] dark:bg-[#202622] dark:text-[#A3AFA8]">
            Belum ada API key AI tambahan yang didaftarkan. Klik{' '}
            <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">Tambah Kunci AI</span>{' '}
            atau{' '}
            <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Tempel Banyak Kunci
            </span>{' '}
            untuk menambahkan beberapa kunci Gemini, Groq, atau OpenAI agar otomatis berpindah saat
            trafik padat.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] dark:divide-[#2C342F] dark:border-[#2C342F]">
            {aiEntries.map((entry, idx) => {
              const presets = AI_MODEL_PRESETS[entry.provider] ?? [];
              const isCustomModel =
                Boolean(customModelEditing[entry.id]) ||
                (Boolean(entry.model) && !presets.some((p) => p.value === entry.model));
              const isRevealed = Boolean(revealedAiKeys[entry.id]);
              const testRes = aiTestResults[entry.id];

              return (
                <div key={entry.id} className="space-y-3 py-4">
                  {/* Top Bar: Priority, Enable toggle, Reorder, Test, Remove */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-6 min-w-7 items-center justify-center rounded-md bg-[#EAF2EF] px-2 font-mono text-xs font-semibold tabular-nums text-[#2F6F5E] dark:bg-[#1D2D27] dark:text-[#57B89E]">
                        #{idx + 1}
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        <input
                          type="checkbox"
                          checked={entry.enabled}
                          onChange={(e) =>
                            handleUpdateAiEntry(entry.id, { enabled: e.target.checked })
                          }
                          className="accent-[#2F6F5E]"
                        />
                        <span>Aktif</span>
                      </label>
                      {!entry.enabled && (
                        <span className="text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                          (Dinonaktifkan sementara)
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleMoveAiEntry(idx, -1)}
                        disabled={idx === 0}
                        title="Naikkan prioritas"
                        className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] disabled:opacity-40 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveAiEntry(idx, 1)}
                        disabled={idx === aiEntries.length - 1}
                        title="Turunkan prioritas"
                        className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] disabled:opacity-40 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTestAiEntry(entry)}
                        disabled={testingAiId === entry.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#57B89E] dark:hover:bg-[#29312C]"
                      >
                        {testingAiId === entry.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        )}
                        <span>{testingAiId === entry.id ? 'Menguji...' : 'Uji Koneksi'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAiEntry(entry.id)}
                        aria-label={`Hapus kunci AI ${entry.label}`}
                        className="rounded-lg p-1.5 text-[#5C645E] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#A3AFA8] dark:hover:bg-red-950/60 dark:hover:text-[#F87171]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Form Fields */}
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Label Kunci
                      </label>
                      <input
                        type="text"
                        value={entry.label}
                        onChange={(e) => handleUpdateAiEntry(entry.id, { label: e.target.value })}
                        placeholder="Mis. Gemini Akun 2"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Penyedia AI
                      </label>
                      <select
                        value={entry.provider}
                        onChange={(e) => {
                          const nextProv = e.target.value as AiProviderType;
                          setCustomModelEditing((prev) => ({ ...prev, [entry.id]: false }));
                          handleUpdateAiEntry(entry.id, {
                            provider: nextProv,
                            model: defaultModelForProvider(nextProv),
                          });
                        }}
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                      >
                        {AI_PROVIDER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                          Model AI
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const nextCustom = !isCustomModel;
                            setCustomModelEditing((prev) => ({
                              ...prev,
                              [entry.id]: nextCustom,
                            }));
                            if (!nextCustom && !presets.some((p) => p.value === entry.model)) {
                              handleUpdateAiEntry(entry.id, {
                                model: defaultModelForProvider(entry.provider),
                              });
                            }
                          }}
                          className="text-[11px] font-medium text-[#2F6F5E] hover:underline dark:text-[#57B89E]"
                        >
                          {isCustomModel ? 'Pilih Preset' : 'Ketik Kustom'}
                        </button>
                      </div>
                      {isCustomModel ? (
                        <input
                          type="text"
                          value={entry.model}
                          onChange={(e) =>
                            handleUpdateAiEntry(entry.id, { model: e.target.value })
                          }
                          placeholder={defaultModelForProvider(entry.provider)}
                          className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                        />
                      ) : (
                        <select
                          value={entry.model}
                          onChange={(e) =>
                            handleUpdateAiEntry(entry.id, { model: e.target.value })
                          }
                          className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                        >
                          {presets.map((preset) => (
                            <option key={preset.value} value={preset.value}>
                              {preset.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        API Key
                      </label>
                      <div className="relative">
                        <input
                          type={isRevealed ? 'text' : 'password'}
                          value={entry.apiKeyInput}
                          onChange={(e) =>
                            handleUpdateAiEntry(entry.id, {
                              apiKeyInput: e.target.value,
                              clearApiKey: false,
                            })
                          }
                          placeholder={
                            entry.hasApiKey && !entry.clearApiKey
                              ? `Tersimpan (${entry.apiKeyPreview})`
                              : 'Tempel API key di sini...'
                          }
                          className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] py-2 pl-3 pr-9 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedAiKeys((prev) => ({
                              ...prev,
                              [entry.id]: !isRevealed,
                            }))
                          }
                          aria-label={isRevealed ? 'Sembunyikan API key' : 'Tampilkan API key'}
                          className="absolute inset-y-0 right-2 flex items-center text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
                        >
                          {isRevealed ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {entry.provider === 'openai_compatible' && (
                      <div className="sm:col-span-12">
                        <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                          Base URL Endpoint (HTTPS)
                        </label>
                        <input
                          type="url"
                          value={entry.baseUrl}
                          onChange={(e) =>
                            handleUpdateAiEntry(entry.id, { baseUrl: e.target.value })
                          }
                          placeholder="https://api.deepseek.com/v1"
                          className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                        />
                      </div>
                    )}
                  </div>

                  {testRes && (
                    <p
                      className={`text-xs ${
                        testRes.ok
                          ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                          : 'text-[#B91C1C] dark:text-[#F87171]'
                      }`}
                    >
                      {testRes.message}{' '}
                      {testRes.latencyMs > 0 && (
                        <span className="font-mono tabular-nums">({testRes.latencyMs} ms)</span>
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Cloud Backup Status + Save CTA */}
        <div className="mt-5 flex flex-col justify-between gap-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F] sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-xs">
            <Cloud
              className={`h-4 w-4 shrink-0 ${
                settings.ai?.backupStatus?.storageMode === 'supabase'
                  ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                  : 'text-[#5C645E] dark:text-[#A3AFA8]'
              }`}
            />
            <span
              className={
                settings.ai?.backupStatus?.storageMode === 'supabase'
                  ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                  : settings.ai?.backupStatus?.storageMode === 'missing_column'
                    ? 'text-[#C97A2B] dark:text-[#E89D4F]'
                    : 'text-[#5C645E] dark:text-[#A3AFA8]'
              }
            >
              {settings.ai?.backupStatus?.storageMode === 'supabase'
                ? `Cadangan konfigurasi AI (${settings.ai.backupStatus.cloudEntriesCount} kunci) terenkripsi di Supabase.`
                : settings.ai?.backupStatus?.message ||
                  'Konfigurasi API AI disimpan aman di server dan otomatis disinkronkan saat login Supabase.'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleSaveAiSettings}
            disabled={savingAi}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2F6F5E] px-5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#25594B] disabled:opacity-60"
          >
            {savingAi && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {savingAi ? 'Menyimpan...' : 'Simpan Pengaturan AI & Simpan ke Supabase'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
