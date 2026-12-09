import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AiBackupStatus,
  AiFailoverMode,
  AiProviderKeyInput,
  AiProviderType,
  ConnectionSettingsPublicView,
  FileCategory,
  TelegramChannelConfig,
} from '../src/types/paud.ts';

const CONFIG_PATH = path.resolve(process.cwd(), '.data', 'server-config.json');

export interface StoredAiEntry {
  id: string;
  label: string;
  provider: AiProviderType;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  enabled: boolean;
}

export interface StoredAiConfig {
  failoverMode: AiFailoverMode;
  useServerGeminiFallback: boolean;
  entries: StoredAiEntry[];
}

export interface StoredServerConfig {
  supabase?: {
    url?: string;
    anonKey?: string;
    serviceRoleKey?: string;
  };
  telegram?: {
    apiId?: string;
    apiHash?: string;
    stringSession?: string;
    accountLabel?: string;
    autoConnectOnBoot?: boolean;
    channels?: TelegramChannelConfig[];
  };
  ai?: StoredAiConfig;
}

let cachedConfig: StoredServerConfig | null = null;

function readStoredConfigSync(): StoredServerConfig {
  if (cachedConfig) return cachedConfig;
  try {
    const raw = fsSync.readFileSync(CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as StoredServerConfig;
    cachedConfig = parsed && typeof parsed === 'object' ? parsed : {};
    return cachedConfig;
  } catch {
    cachedConfig = {};
    return cachedConfig;
  }
}

async function writeStoredConfig(next: StoredServerConfig): Promise<void> {
  await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
  await fs.writeFile(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf-8');
  cachedConfig = next;
}

export function maskSecret(value?: string): string {
  const trimmed = value?.trim() || '';
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••${trimmed.slice(-4)}`;
}

export function validateHttpsUrl(rawUrl: string): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, error: 'URL tidak boleh kosong.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format URL tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'URL Supabase harus menggunakan protokol https://' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.local')
  ) {
    return { valid: false, error: 'Host jaringan lokal tidak diizinkan untuk koneksi eksternal.' };
  }
  return { valid: true, normalized: parsed.origin };
}

export function validateHttpsEndpointUrl(
  rawUrl: string
): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, error: 'URL endpoint tidak boleh kosong.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format URL endpoint tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Endpoint AI kustom wajib menggunakan protokol https://' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.local')
  ) {
    return { valid: false, error: 'Host jaringan lokal tidak diizinkan untuk endpoint AI eksternal.' };
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return { valid: true, normalized: `${parsed.origin}${cleanPath}` };
}

export function getEffectiveSupabaseConfig(): {
  url?: string;
  anonKey?: string;
  serviceRoleKey?: string;
  source: 'env' | 'config' | 'none';
} {
  const cfg = readStoredConfigSync().supabase;
  const envUrl = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim();
  const envAnon =
    process.env.SUPABASE_ANON_KEY?.trim() || process.env.VITE_SUPABASE_ANON_KEY?.trim();
  const envService = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  const url = cfg?.url?.trim() || envUrl || undefined;
  const anonKey = cfg?.anonKey?.trim() || envAnon || undefined;
  const serviceRoleKey = cfg?.serviceRoleKey?.trim() || envService || undefined;

  const hasCfg = Boolean(cfg?.url?.trim() || cfg?.anonKey?.trim() || cfg?.serviceRoleKey?.trim());
  const hasEnv = Boolean(envUrl || envAnon || envService);

  return {
    url,
    anonKey,
    serviceRoleKey,
    source: hasCfg ? 'config' : hasEnv ? 'env' : 'none',
  };
}

function parseEnvChannels(): TelegramChannelConfig[] {
  const jsonRaw = process.env.TELEGRAM_CHANNELS_JSON?.trim();
  if (jsonRaw) {
    try {
      const arr = JSON.parse(jsonRaw);
      if (Array.isArray(arr)) {
        return arr
          .filter((item) => item && typeof item.chatId === 'string' && item.chatId.trim())
          .map((item, index) => ({
            id: String(item.id || `env-ch-${index + 1}`),
            label: String(item.label || `Channel Arsip ${index + 1}`),
            chatId: String(item.chatId).trim(),
            accessHash: item.accessHash ? String(item.accessHash) : undefined,
            categories: Array.isArray(item.categories) ? item.categories : [],
            isDefault: Boolean(item.isDefault ?? index === 0),
          }));
      }
    } catch {
      // Ignore malformed env JSON
    }
  }

  const singleId = process.env.TELEGRAM_DEFAULT_CHANNEL_ID?.trim();
  if (singleId) {
    return [
      {
        id: 'env-default',
        label: 'Channel Privat Utama',
        chatId: singleId,
        categories: [],
        isDefault: true,
      },
    ];
  }

  return [];
}

export function getEffectiveTelegramConfig(): {
  apiId?: number;
  apiIdRaw: string;
  apiHash?: string;
  stringSession?: string;
  accountLabel: string;
  autoConnectOnBoot: boolean;
  channels: TelegramChannelConfig[];
  source: 'env' | 'config' | 'none';
} {
  const cfg = readStoredConfigSync().telegram;
  const envApiId = process.env.TELEGRAM_API_ID?.trim();
  const envApiHash = process.env.TELEGRAM_API_HASH?.trim();
  const envSession = process.env.TELEGRAM_STRING_SESSION?.trim();
  const envChannels = parseEnvChannels();

  const apiIdRaw = cfg?.apiId?.trim() || envApiId || '';
  const parsedId = Number(apiIdRaw);
  const apiId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : undefined;
  const apiHash = cfg?.apiHash?.trim() || envApiHash || undefined;
  const stringSession = cfg?.stringSession?.trim() || envSession || undefined;
  const accountLabel = cfg?.accountLabel?.trim() || (envSession ? 'Sesi Environment Server' : '');
  const autoConnectOnBoot = cfg?.autoConnectOnBoot !== false;
  const channels =
    Array.isArray(cfg?.channels) && cfg.channels.length > 0 ? cfg.channels : envChannels;

  const hasCfg = Boolean(
    cfg?.apiId?.trim() ||
      cfg?.apiHash?.trim() ||
      cfg?.stringSession?.trim() ||
      (cfg?.channels && cfg.channels.length > 0)
  );
  const hasEnv = Boolean(envApiId || envApiHash || envSession || envChannels.length > 0);

  return {
    apiId,
    apiIdRaw,
    apiHash,
    stringSession,
    accountLabel,
    autoConnectOnBoot,
    channels,
    source: hasCfg ? 'config' : hasEnv ? 'env' : 'none',
  };
}

export async function updateSupabaseConfig(input: {
  url: string;
  anonKey: string;
  serviceRoleKey?: string;
  clearServiceRoleKey?: boolean;
}): Promise<void> {
  const current = readStoredConfigSync();
  const existing = current.supabase ?? {};
  const nextService = input.clearServiceRoleKey
    ? ''
    : input.serviceRoleKey?.trim()
      ? input.serviceRoleKey.trim()
      : existing.serviceRoleKey;

  await writeStoredConfig({
    ...current,
    supabase: {
      url: input.url.trim().replace(/\/+$/, ''),
      anonKey: input.anonKey.trim(),
      ...(nextService ? { serviceRoleKey: nextService } : {}),
    },
  });
}

export async function updateTelegramAuthConfig(input: {
  apiId?: string;
  apiHash?: string;
  stringSession?: string;
  accountLabel?: string;
  autoConnectOnBoot?: boolean;
  clearSession?: boolean;
}): Promise<void> {
  const current = readStoredConfigSync();
  const existing = current.telegram ?? {};

  const nextApiId = input.apiId?.trim() || existing.apiId;
  const nextApiHash = input.apiHash?.trim() || existing.apiHash;
  const nextSession = input.clearSession
    ? ''
    : input.stringSession !== undefined
      ? input.stringSession.trim()
      : existing.stringSession;
  const nextLabel = input.clearSession
    ? ''
    : input.accountLabel !== undefined
      ? input.accountLabel.trim()
      : existing.accountLabel;
  const nextAutoConnect = input.clearSession
    ? false
    : input.autoConnectOnBoot !== undefined
      ? input.autoConnectOnBoot
      : nextSession
        ? true
        : existing.autoConnectOnBoot ?? true;

  await writeStoredConfig({
    ...current,
    telegram: {
      ...existing,
      ...(nextApiId ? { apiId: nextApiId } : {}),
      ...(nextApiHash ? { apiHash: nextApiHash } : {}),
      ...(nextSession ? { stringSession: nextSession } : { stringSession: '' }),
      ...(nextLabel ? { accountLabel: nextLabel } : { accountLabel: '' }),
      autoConnectOnBoot: nextAutoConnect,
    },
  });
}

export async function updateTelegramChannelsConfig(
  channels: TelegramChannelConfig[]
): Promise<TelegramChannelConfig[]> {
  const current = readStoredConfigSync();
  const existing = current.telegram ?? {};

  const sanitized: TelegramChannelConfig[] = channels
    .filter((c) => c && c.chatId.trim())
    .map((c, idx) => ({
      id: c.id?.trim() || crypto.randomUUID(),
      label: c.label?.trim() || `Channel Privat ${idx + 1}`,
      chatId: c.chatId.trim(),
      ...(c.accessHash?.trim() ? { accessHash: c.accessHash.trim() } : {}),
      categories: Array.isArray(c.categories) ? c.categories : [],
      isDefault: Boolean(c.isDefault),
    }));

  if (sanitized.length > 0 && !sanitized.some((c) => c.isDefault)) {
    sanitized[0].isDefault = true;
  }

  await writeStoredConfig({
    ...current,
    telegram: {
      ...existing,
      channels: sanitized,
    },
  });

  return sanitized;
}

export async function restoreTelegramConfigFromBackup(backup: {
  apiId?: string;
  apiHash?: string;
  stringSession?: string;
  accountLabel?: string;
  autoConnectOnBoot?: boolean;
  channels?: TelegramChannelConfig[];
}): Promise<boolean> {
  const current = readStoredConfigSync();
  const existing = current.telegram ?? {};
  const effective = getEffectiveTelegramConfig();

  let changed = false;
  const nextTelegram: NonNullable<StoredServerConfig['telegram']> = { ...existing };

  if (!effective.apiIdRaw && backup.apiId?.trim()) {
    nextTelegram.apiId = backup.apiId.trim();
    changed = true;
  }
  if (!effective.apiHash && backup.apiHash?.trim()) {
    nextTelegram.apiHash = backup.apiHash.trim();
    changed = true;
  }
  if (!effective.stringSession && backup.stringSession?.trim()) {
    nextTelegram.stringSession = backup.stringSession.trim();
    if (backup.accountLabel?.trim()) {
      nextTelegram.accountLabel = backup.accountLabel.trim();
    }
    nextTelegram.autoConnectOnBoot = backup.autoConnectOnBoot !== false;
    changed = true;
  } else if (
    effective.stringSession &&
    !existing.accountLabel?.trim() &&
    backup.accountLabel?.trim()
  ) {
    nextTelegram.accountLabel = backup.accountLabel.trim();
    changed = true;
  }

  if (
    effective.channels.length === 0 &&
    Array.isArray(backup.channels) &&
    backup.channels.length > 0
  ) {
    nextTelegram.channels = backup.channels
      .filter((c) => c && typeof c.chatId === 'string' && c.chatId.trim())
      .map((c, idx) => ({
        id: c.id?.trim() || crypto.randomUUID(),
        label: c.label?.trim() || `Channel Privat ${idx + 1}`,
        chatId: c.chatId.trim(),
        ...(c.accessHash?.trim() ? { accessHash: c.accessHash.trim() } : {}),
        categories: Array.isArray(c.categories) ? c.categories : [],
        isDefault: Boolean(c.isDefault),
      }));
    if (nextTelegram.channels.length > 0 && !nextTelegram.channels.some((c) => c.isDefault)) {
      nextTelegram.channels[0].isDefault = true;
    }
    changed = true;
  }

  if (!changed) return false;

  await writeStoredConfig({
    ...current,
    telegram: nextTelegram,
  });
  return true;
}

export function resolveTargetChannel(
  requestedChannelId?: string | null,
  category?: FileCategory
): TelegramChannelConfig | null {
  const { channels } = getEffectiveTelegramConfig();
  if (channels.length === 0) return null;

  if (requestedChannelId) {
    const direct = channels.find(
      (c) => c.id === requestedChannelId || c.chatId === requestedChannelId
    );
    if (direct) return direct;
  }

  if (category) {
    const mapped = channels.find((c) => c.categories.includes(category));
    if (mapped) return mapped;
  }

  return channels.find((c) => c.isDefault) || channels[0] || null;
}

const VALID_AI_PROVIDERS = new Set<AiProviderType>([
  'gemini',
  'groq',
  'openai',
  'openai_compatible',
]);

function defaultModelForProvider(provider: AiProviderType): string {
  if (provider === 'groq') return 'llama-3.3-70b-versatile';
  if (provider === 'openai') return 'gpt-4o-mini';
  if (provider === 'openai_compatible') return 'gpt-4o-mini';
  return 'gemini-4-hydrogen';
}

export function getEffectiveAiConfig(): StoredAiConfig {
  const raw = readStoredConfigSync().ai;
  const entriesRaw = Array.isArray(raw?.entries) ? raw.entries : [];
  const entries: StoredAiEntry[] = entriesRaw
    .filter((item): item is StoredAiEntry => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const provider: AiProviderType = VALID_AI_PROVIDERS.has(item.provider)
        ? item.provider
        : 'gemini';
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `ai-${idx + 1}`,
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim()
            : `Kunci AI ${idx + 1}`,
        provider,
        model:
          typeof item.model === 'string' && item.model.trim()
            ? item.model.trim()
            : defaultModelForProvider(provider),
        ...(typeof item.baseUrl === 'string' && item.baseUrl.trim()
          ? { baseUrl: item.baseUrl.trim().replace(/\/+$/, '') }
          : {}),
        ...(typeof item.apiKey === 'string' && item.apiKey.trim()
          ? { apiKey: item.apiKey.trim() }
          : {}),
        enabled: item.enabled !== false,
      };
    });

  return {
    failoverMode: raw?.failoverMode === 'primary_only' ? 'primary_only' : 'auto',
    useServerGeminiFallback: raw?.useServerGeminiFallback !== false,
    entries,
  };
}

export async function updateAiConfig(input: {
  failoverMode?: AiFailoverMode;
  useServerGeminiFallback?: boolean;
  entries: AiProviderKeyInput[];
}): Promise<StoredAiConfig> {
  const current = readStoredConfigSync();
  const prevAi = getEffectiveAiConfig();
  const prevById = new Map(prevAi.entries.map((e) => [e.id, e]));

  const nextEntries: StoredAiEntry[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < input.entries.length; i += 1) {
    const raw = input.entries[i];
    if (!raw || typeof raw !== 'object') continue;
    const provider: AiProviderType = VALID_AI_PROVIDERS.has(raw.provider)
      ? raw.provider
      : 'gemini';
    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    const id = rawId && !seenIds.has(rawId) ? rawId : crypto.randomUUID();
    seenIds.add(id);

    const prevEntry = rawId ? prevById.get(rawId) : undefined;
    const incomingKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
    const resolvedKey = raw.clearApiKey ? '' : incomingKey || prevEntry?.apiKey || '';

    let cleanBaseUrl: string | undefined;
    if (provider === 'openai_compatible') {
      const rawUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl.trim() : '';
      if (rawUrl) {
        const check = validateHttpsEndpointUrl(rawUrl);
        if (!check.valid || !check.normalized) {
          throw new Error(
            check.error || `Endpoint URL pada "${raw.label || `Kunci ${i + 1}`}" tidak valid.`
          );
        }
        cleanBaseUrl = check.normalized;
      }
    }

    nextEntries.push({
      id,
      label: raw.label?.trim() || `Kunci ${provider.toUpperCase()} ${nextEntries.length + 1}`,
      provider,
      model: raw.model?.trim() || defaultModelForProvider(provider),
      ...(cleanBaseUrl ? { baseUrl: cleanBaseUrl } : {}),
      ...(resolvedKey ? { apiKey: resolvedKey } : {}),
      enabled: raw.enabled !== false,
    });
  }

  const nextAi: StoredAiConfig = {
    failoverMode: input.failoverMode === 'primary_only' ? 'primary_only' : 'auto',
    useServerGeminiFallback: input.useServerGeminiFallback !== false,
    entries: nextEntries,
  };

  await writeStoredConfig({
    ...current,
    ai: nextAi,
  });

  return nextAi;
}

export async function restoreAiConfigFromBackup(backup: StoredAiConfig): Promise<boolean> {
  const current = readStoredConfigSync();
  const existing = getEffectiveAiConfig();
  if (existing.entries.length > 0) {
    return false;
  }
  if (!backup || !Array.isArray(backup.entries) || backup.entries.length === 0) {
    return false;
  }

  const sanitizedEntries: StoredAiEntry[] = backup.entries
    .filter((e) => e && typeof e === 'object')
    .map((e, idx) => {
      const provider: AiProviderType = VALID_AI_PROVIDERS.has(e.provider)
        ? e.provider
        : 'gemini';
      return {
        id: typeof e.id === 'string' && e.id.trim() ? e.id.trim() : crypto.randomUUID(),
        label:
          typeof e.label === 'string' && e.label.trim()
            ? e.label.trim()
            : `Kunci AI ${idx + 1}`,
        provider,
        model:
          typeof e.model === 'string' && e.model.trim()
            ? e.model.trim()
            : defaultModelForProvider(provider),
        ...(typeof e.baseUrl === 'string' && e.baseUrl.trim()
          ? { baseUrl: e.baseUrl.trim().replace(/\/+$/, '') }
          : {}),
        ...(typeof e.apiKey === 'string' && e.apiKey.trim()
          ? { apiKey: e.apiKey.trim() }
          : {}),
        enabled: e.enabled !== false,
      };
    });

  if (sanitizedEntries.length === 0) return false;

  await writeStoredConfig({
    ...current,
    ai: {
      failoverMode: backup.failoverMode === 'primary_only' ? 'primary_only' : 'auto',
      useServerGeminiFallback: backup.useServerGeminiFallback !== false,
      entries: sanitizedEntries,
    },
  });
  return true;
}

export function getPublicConnectionSettings(
  backupStatus?: ConnectionSettingsPublicView['telegram']['backupStatus'],
  aiBackupStatus?: AiBackupStatus
): ConnectionSettingsPublicView {
  const sb = getEffectiveSupabaseConfig();
  const tg = getEffectiveTelegramConfig();
  const ai = getEffectiveAiConfig();

  return {
    supabase: {
      url: sb.url || '',
      anonKey: sb.anonKey || '',
      hasServiceRoleKey: Boolean(sb.serviceRoleKey),
      serviceRolePreview: maskSecret(sb.serviceRoleKey),
      source: sb.source,
    },
    telegram: {
      apiId: tg.apiIdRaw,
      hasApiHash: Boolean(tg.apiHash),
      apiHashPreview: maskSecret(tg.apiHash),
      hasSession: Boolean(tg.stringSession),
      sessionPreview: maskSecret(tg.stringSession),
      accountLabel: tg.accountLabel,
      autoConnectOnBoot: tg.autoConnectOnBoot,
      source: tg.source,
      channels: tg.channels,
      ...(backupStatus ? { backupStatus } : {}),
    },
    ai: {
      failoverMode: ai.failoverMode,
      useServerGeminiFallback: ai.useServerGeminiFallback,
      serverGeminiAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()),
      entries: ai.entries.map((entry) => ({
        id: entry.id,
        label: entry.label,
        provider: entry.provider,
        model: entry.model,
        ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
        enabled: entry.enabled,
        hasApiKey: Boolean(entry.apiKey?.trim()),
        apiKeyPreview: maskSecret(entry.apiKey),
      })),
      ...(aiBackupStatus ? { backupStatus: aiBackupStatus } : {}),
    },
  };
}
