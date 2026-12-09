import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Api, TelegramClient, client as tgClient, extensions, sessions } from 'telegram';
import {
  getEffectiveTelegramConfig,
  resolveTargetChannel,
  updateTelegramAuthConfig,
  updateTelegramChannelsConfig,
} from './config.ts';
import type {
  FileCategory,
  TelegramChannelConfig,
  TelegramDialogChannel,
  TelegramTestResult,
} from '../src/types/paud.ts';

const LOCAL_UPLOADS_DIR = path.resolve(process.cwd(), '.data', 'uploads');

const VALID_CATEGORIES: FileCategory[] = [
  'hasil_karya',
  'foto_berseri',
  'foto_anak',
  'ekspor_modul',
  'ekspor_rapor',
  'dokumen_pembelajaran',
];

interface PendingLogin {
  client: TelegramClient;
  apiId: number;
  apiHash: string;
  phoneNumber: string;
  phoneCodeHash: string;
  expiresAt: number;
}

const pendingLogins = new Map<string, PendingLogin>();
let activeClient: TelegramClient | null = null;
let activeClientSignature = '';
let activeClientConnectPromise: Promise<TelegramClient> | null = null;
let lastTelegramActivityAt = 0;
let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
let ensureChannelPromise: Promise<{
  channel: TelegramChannelConfig;
  autoCreated: boolean;
  autoPicked: boolean;
} | null> | null = null;

const DEFAULT_AUTO_CHANNEL_TITLE = 'Arsip Buku Kerja PAUD';
const KEEPALIVE_INTERVAL_MS = 45_000;
const STALE_SOCKET_CHECK_MS = 60_000;

function createSilentLogger() {
  return new extensions.Logger('error' as never);
}

function createTelegramClientInstance(
  stringSession: string,
  apiId: number,
  apiHash: string
): TelegramClient {
  return new TelegramClient(new sessions.StringSession(stringSession), apiId, apiHash, {
    connectionRetries: 8,
    retryDelay: 2000,
    requestRetries: 5,
    autoReconnect: true,
    timeout: 30,
    floodSleepThreshold: 60,
    baseLogger: createSilentLogger(),
  });
}

function isFatalTelegramAuthError(error: unknown): boolean {
  const raw =
    (error as { errorMessage?: string; message?: string })?.errorMessage ||
    (error instanceof Error ? error.message : String(error));
  return (
    raw.includes('AUTH_KEY_UNREGISTERED') ||
    raw.includes('SESSION_REVOKED') ||
    raw.includes('USER_DEACTIVATED') ||
    raw.includes('AUTH_KEY_INVALID') ||
    raw.includes('AUTH_KEY_DUPLICATED')
  );
}

function isTransientTelegramNetworkError(error: unknown): boolean {
  if (isFatalTelegramAuthError(error)) return false;
  const raw = (
    (error as { errorMessage?: string; message?: string })?.errorMessage ||
    (error instanceof Error ? error.message : String(error))
  ).toUpperCase();
  return (
    raw.includes('CONNECTION_NOT_INITED') ||
    raw.includes('NOT CONNECTED') ||
    raw.includes('DISCONNECTED') ||
    raw.includes('TIMEOUT') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ECONNREFUSED') ||
    raw.includes('EPIPE') ||
    raw.includes('ENOTFOUND') ||
    raw.includes('BROKEN PIPE') ||
    raw.includes('RPC_CALL_FAIL') ||
    raw.includes('SOCKET') ||
    raw.includes('CONNECTION CLOSED') ||
    raw.includes('WORKERS') ||
    raw.includes('NETWORK')
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`TIMEOUT: ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function stopTelegramKeepalive() {
  if (keepaliveTimer) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
}

function startTelegramKeepalive() {
  if (keepaliveTimer) return;
  keepaliveTimer = setInterval(async () => {
    if (!hasTelegramSession()) {
      stopTelegramKeepalive();
      return;
    }
    if (!activeClient || activeClientConnectPromise) return;
    if (Date.now() - lastTelegramActivityAt < KEEPALIVE_INTERVAL_MS) return;

    try {
      if (!activeClient.connected) {
        await withTimeout(activeClient.connect(), 12_000, 'keepalive connect');
      }
      const ok = await withTimeout(activeClient.checkAuthorization(), 10_000, 'keepalive auth');
      if (ok) {
        lastTelegramActivityAt = Date.now();
      } else {
        await resetTelegramClientPool();
      }
    } catch (err) {
      if (!isFatalTelegramAuthError(err)) {
        // Drop broken idle socket cleanly so next operation reconnects transparently; never clear saved session
        await resetTelegramClientPool();
      }
    }
  }, KEEPALIVE_INTERVAL_MS);
  keepaliveTimer.unref?.();
}

function cleanupExpiredLogins() {
  const now = Date.now();
  for (const [token, entry] of pendingLogins.entries()) {
    if (entry.expiresAt <= now) {
      entry.client.disconnect().catch(() => {});
      pendingLogins.delete(token);
    }
  }
}

function formatTelegramError(error: unknown): string {
  const raw =
    (error as { errorMessage?: string; message?: string })?.errorMessage ||
    (error instanceof Error ? error.message : String(error));

  if (raw.includes('PHONE_NUMBER_INVALID')) {
    return 'Format nomor telepon Telegram tidak valid. Gunakan kode negara, contoh +6281234567890.';
  }
  if (raw.includes('PHONE_CODE_INVALID')) {
    return 'Kode OTP salah. Periksa kembali pesan dari Telegram.';
  }
  if (raw.includes('PHONE_CODE_EXPIRED')) {
    return 'Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode baru.';
  }
  if (raw.includes('PASSWORD_HASH_INVALID')) {
    return 'Kata sandi Verifikasi Dua Langkah (2FA) tidak cocok.';
  }
  if (raw.includes('API_ID_INVALID') || raw.includes('API_ID_PUBLISHED_FLOOD')) {
    return 'API ID atau API Hash Telegram tidak valid. Periksa kembali dari my.telegram.org.';
  }
  if (raw.includes('AUTH_KEY_UNREGISTERED') || raw.includes('SESSION_REVOKED')) {
    return 'Sesi Telegram sudah dicabut atau kedaluwarsa. Silakan hubungkan ulang akun Telegram.';
  }
  if (raw.includes('CHAT_ADMIN_REQUIRED') || raw.includes('CHAT_WRITE_FORBIDDEN')) {
    return 'Akun Telegram ini belum memiliki hak kirim pesan di channel tersebut.';
  }
  if (raw.includes('FLOOD_WAIT')) {
    return 'Terlalu banyak permintaan ke server Telegram. Tunggu beberapa saat lalu coba lagi.';
  }
  if (isTransientTelegramNetworkError(error)) {
    return 'Koneksi ke server Telegram sempat terganggu. Silakan coba ulang beberapa detik lagi (sesi akun tetap tersimpan).';
  }
  return raw || 'Terjadi kendala saat menghubungi server Telegram.';
}

async function verifyActiveClientSocket(client: TelegramClient): Promise<boolean> {
  try {
    if (!client.connected) {
      await withTimeout(client.connect(), 12_000, 'reconnect existing client');
    }
    if (Date.now() - lastTelegramActivityAt > STALE_SOCKET_CHECK_MS) {
      const ok = await withTimeout(client.checkAuthorization(), 10_000, 'verify socket');
      if (!ok) return false;
    }
    lastTelegramActivityAt = Date.now();
    return Boolean(client.connected);
  } catch {
    return false;
  }
}

async function getConnectedTelegramClient(forceReconnect = false): Promise<TelegramClient> {
  const cfg = getEffectiveTelegramConfig();
  if (!cfg.apiId || !cfg.apiHash || !cfg.stringSession) {
    throw new Error('Koneksi akun Telegram (API ID, API Hash, dan Sesi) belum lengkap.');
  }

  const signature = `${cfg.apiId}|${cfg.apiHash}|${cfg.stringSession}`;

  if (!forceReconnect && activeClient && activeClientSignature === signature) {
    const alive = await verifyActiveClientSocket(activeClient);
    if (alive) {
      startTelegramKeepalive();
      return activeClient;
    }
    await activeClient.disconnect().catch(() => {});
    activeClient = null;
  }

  if (activeClientConnectPromise && activeClientSignature === signature && !forceReconnect) {
    return activeClientConnectPromise;
  }

  if (activeClient) {
    await activeClient.disconnect().catch(() => {});
    activeClient = null;
  }

  activeClientSignature = signature;
  activeClientConnectPromise = (async () => {
    const client = createTelegramClientInstance(cfg.stringSession!, cfg.apiId!, cfg.apiHash!);
    await withTimeout(client.connect(), 20_000, 'connect telegram');
    const authorized = await withTimeout(
      client.checkAuthorization(),
      12_000,
      'check authorization'
    );
    if (!authorized) {
      await client.disconnect().catch(() => {});
      throw new Error('Sesi Telegram belum terautentikasi atau sudah kedaluwarsa.');
    }
    activeClient = client;
    lastTelegramActivityAt = Date.now();
    startTelegramKeepalive();
    return client;
  })();

  try {
    return await activeClientConnectPromise;
  } catch (err) {
    activeClient = null;
    throw err;
  } finally {
    activeClientConnectPromise = null;
  }
}

async function withTelegramClient<T>(fn: (client: TelegramClient) => Promise<T>): Promise<T> {
  const client = await getConnectedTelegramClient(false);
  try {
    const result = await fn(client);
    lastTelegramActivityAt = Date.now();
    return result;
  } catch (error) {
    if (!isTransientTelegramNetworkError(error)) {
      throw error;
    }
    const freshClient = await getConnectedTelegramClient(true);
    const retryResult = await fn(freshClient);
    lastTelegramActivityAt = Date.now();
    return retryResult;
  }
}

export async function resetTelegramClientPool(): Promise<void> {
  ensureChannelPromise = null;
  stopTelegramKeepalive();
  if (activeClient) {
    await activeClient.disconnect().catch(() => {});
    activeClient = null;
    activeClientSignature = '';
  }
}

export async function ensureLiveTelegramConnection(): Promise<{
  ok: boolean;
  accountLabel?: string;
  message: string;
}> {
  if (!hasTelegramSession()) {
    return {
      ok: false,
      message: 'Akun Telegram belum terhubung.',
    };
  }
  try {
    const me = await withTelegramClient(async (client) => (await client.getMe()) as Api.User);
    const label = formatUserLabel(me);
    return {
      ok: true,
      accountLabel: label,
      message: `Koneksi Telegram aktif dan stabil (${label}).`,
    };
  } catch (error) {
    return {
      ok: false,
      message: formatTelegramError(error),
    };
  }
}

export function hasTelegramSession(): boolean {
  const cfg = getEffectiveTelegramConfig();
  return Boolean(cfg.apiId && cfg.apiHash && cfg.stringSession);
}

export function isTelegramConfigured(): boolean {
  const cfg = getEffectiveTelegramConfig();
  return Boolean(cfg.apiId && cfg.apiHash && cfg.stringSession && cfg.channels.length > 0);
}

function formatUserLabel(me: Api.User): string {
  const fullName = [me.firstName, me.lastName].filter(Boolean).join(' ').trim();
  if (me.username && fullName) return `${fullName} (@${me.username})`;
  if (me.username) return `@${me.username}`;
  if (fullName) return fullName;
  return me.phone ? `+${me.phone}` : 'Akun Telegram Terhubung';
}

export async function startTelegramPhoneLogin(input: {
  apiId?: string | number;
  apiHash?: string;
  phoneNumber: string;
}): Promise<{ loginToken: string; isCodeViaApp: boolean }> {
  cleanupExpiredLogins();

  const saved = getEffectiveTelegramConfig();
  const apiId = Number(input.apiId || saved.apiIdRaw);
  const apiHash = (input.apiHash?.trim() || saved.apiHash || '').trim();
  const phoneNumber = input.phoneNumber.trim();

  if (!Number.isInteger(apiId) || apiId <= 0) {
    throw new Error('API ID Telegram harus berupa angka valid dari my.telegram.org.');
  }
  if (!apiHash) {
    throw new Error('API Hash Telegram wajib diisi.');
  }
  if (!phoneNumber.startsWith('+') || phoneNumber.length < 8) {
    throw new Error('Masukkan nomor telepon lengkap dengan kode negara, misalnya +628123456789.');
  }

  const client = createTelegramClientInstance('', apiId, apiHash);

  try {
    await client.connect();
    const { phoneCodeHash, isCodeViaApp } = await client.sendCode({ apiId, apiHash }, phoneNumber);
    const loginToken = crypto.randomUUID();
    pendingLogins.set(loginToken, {
      client,
      apiId,
      apiHash,
      phoneNumber,
      phoneCodeHash,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return { loginToken, isCodeViaApp };
  } catch (error) {
    await client.disconnect().catch(() => {});
    throw new Error(formatTelegramError(error));
  }
}

export async function completeTelegramPhoneLogin(input: {
  loginToken: string;
  phoneCode: string;
  password?: string;
}): Promise<{ ok: boolean; needsPassword?: boolean; accountLabel?: string }> {
  cleanupExpiredLogins();
  const pending = pendingLogins.get(input.loginToken);
  if (!pending) {
    throw new Error('Sesi OTP sudah kedaluwarsa. Silakan minta kode OTP baru.');
  }

  const { client, apiId, apiHash, phoneNumber, phoneCodeHash } = pending;

  try {
    try {
      await client.invoke(
        new Api.auth.SignIn({
          phoneNumber,
          phoneCodeHash,
          phoneCode: input.phoneCode.trim(),
        })
      );
    } catch (signInErr) {
      const errCode = (signInErr as { errorMessage?: string })?.errorMessage || '';
      if (errCode === 'SESSION_PASSWORD_NEEDED') {
        if (!input.password) {
          return { ok: false, needsPassword: true };
        }
        await client.signInWithPassword(
          { apiId, apiHash },
          {
            password: async () => input.password!,
            onError: async (err) => {
              throw err;
            },
          }
        );
      } else {
        throw signInErr;
      }
    }

    const me = (await client.getMe()) as Api.User;
    const stringSession = (client.session as sessions.StringSession).save() || '';
    const accountLabel = formatUserLabel(me);

    await updateTelegramAuthConfig({
      apiId: String(apiId),
      apiHash,
      stringSession,
      accountLabel,
    });

    pendingLogins.delete(input.loginToken);
    await resetTelegramClientPool();
    activeClient = client;
    activeClientSignature = `${apiId}|${apiHash}|${stringSession}`;
    lastTelegramActivityAt = Date.now();
    startTelegramKeepalive();

    return { ok: true, accountLabel };
  } catch (error) {
    throw new Error(formatTelegramError(error));
  }
}

export async function connectWithStringSession(input: {
  apiId?: string | number;
  apiHash?: string;
  stringSession: string;
}): Promise<{ ok: boolean; accountLabel: string }> {
  const saved = getEffectiveTelegramConfig();
  const apiId = Number(input.apiId || saved.apiIdRaw);
  const apiHash = (input.apiHash?.trim() || saved.apiHash || '').trim();
  const sessionStr = input.stringSession.trim();

  if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash) {
    throw new Error('API ID dan API Hash wajib diisi terlebih dahulu.');
  }
  if (!sessionStr) {
    throw new Error('String Session tidak boleh kosong.');
  }

  const client = createTelegramClientInstance(sessionStr, apiId, apiHash);

  try {
    await withTimeout(client.connect(), 20_000, 'connect string session');
    const authorized = await withTimeout(
      client.checkAuthorization(),
      12_000,
      'check string session auth'
    );
    if (!authorized) {
      throw new Error('String Session tidak aktif atau sudah kedaluwarsa.');
    }
    const me = (await client.getMe()) as Api.User;
    const accountLabel = formatUserLabel(me);

    await updateTelegramAuthConfig({
      apiId: String(apiId),
      apiHash,
      stringSession: sessionStr,
      accountLabel,
    });

    await resetTelegramClientPool();
    activeClient = client;
    activeClientSignature = `${apiId}|${apiHash}|${sessionStr}`;
    lastTelegramActivityAt = Date.now();
    startTelegramKeepalive();

    return { ok: true, accountLabel };
  } catch (error) {
    await client.disconnect().catch(() => {});
    throw new Error(formatTelegramError(error));
  }
}

export async function disconnectTelegramSession(): Promise<void> {
  await resetTelegramClientPool();
  await updateTelegramAuthConfig({ clearSession: true });
}

function toPeerChatId(entityId: { toString(): string }): string {
  const raw = entityId.toString();
  return raw.startsWith('-100') ? raw : `-100${raw}`;
}

async function resolveChannelEntity(client: TelegramClient, channelChatId: string) {
  const trimmed = channelChatId.trim();
  const numericTarget = /^-?\d+$/.test(trimmed) ? Number(trimmed) : trimmed;

  try {
    return await client.getEntity(numericTarget);
  } catch {
    // Populate entity cache from dialogs and retry
    const dialogs = await client.getDialogs({ limit: 150 });
    const match = dialogs.find((d) => {
      if (!d.entity || !('id' in d.entity)) return false;
      const peerId = toPeerChatId(d.entity.id);
      return peerId === trimmed || d.id?.toString() === trimmed;
    });
    if (match?.entity) {
      return match.entity;
    }
    return await client.getEntity(numericTarget);
  }
}

export async function listUserPrivateChannels(): Promise<TelegramDialogChannel[]> {
  try {
    const dialogs = await withTelegramClient((client) => client.getDialogs({ limit: 120 }));

    const channels: TelegramDialogChannel[] = [];
    for (const dialog of dialogs) {
      const entity = dialog.entity;
      if (entity && entity instanceof Api.Channel && !entity.megagroup) {
        channels.push({
          chatId: toPeerChatId(entity.id),
          accessHash: entity.accessHash?.toString(),
          title: entity.title || dialog.title || 'Channel Tanpa Nama',
          isPrivate: !entity.username,
          participantsCount: entity.participantsCount,
        });
      }
    }

    // Prioritize private channels first
    channels.sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate));
    return channels;
  } catch (error) {
    throw new Error(formatTelegramError(error));
  }
}

export async function createPrivateChannel(input: {
  title: string;
  about?: string;
  categories?: FileCategory[];
  isDefault?: boolean;
}): Promise<{ channel: TelegramChannelConfig; allChannels: TelegramChannelConfig[] }> {
  const title = input.title.trim();
  if (!title) {
    throw new Error('Nama channel privat wajib diisi.');
  }

  try {
    const updates = await withTelegramClient((client) =>
      client.invoke(
        new Api.channels.CreateChannel({
          title,
          about: input.about?.trim() || 'Arsip privat dokumentasi pembelajaran Buku Kerja Guru PAUD',
          megagroup: false,
          broadcast: true,
        })
      )
    );

    const createdChat = (updates as Api.Updates).chats?.find(
      (c): c is Api.Channel => c instanceof Api.Channel
    );

    if (!createdChat) {
      throw new Error('Telegram tidak mengembalikan detail channel baru.');
    }

    const newChannel: TelegramChannelConfig = {
      id: crypto.randomUUID(),
      label: createdChat.title || title,
      chatId: toPeerChatId(createdChat.id),
      accessHash: createdChat.accessHash?.toString(),
      categories: Array.isArray(input.categories) ? input.categories : [],
      isDefault: Boolean(input.isDefault),
    };

    const existing = getEffectiveTelegramConfig().channels;
    const nextList = newChannel.isDefault
      ? existing.map((c) => ({ ...c, isDefault: false })).concat(newChannel)
      : existing.concat({
          ...newChannel,
          isDefault: existing.length === 0,
        });

    const savedList = await updateTelegramChannelsConfig(nextList);
    return {
      channel: savedList.find((c) => c.chatId === newChannel.chatId) || newChannel,
      allChannels: savedList,
    };
  } catch (error) {
    throw new Error(formatTelegramError(error));
  }
}

export async function testSendToChannel(input: {
  chatId: string;
  label?: string;
}): Promise<TelegramTestResult> {
  const chatId = input.chatId.trim();
  if (!chatId) {
    return { ok: false, message: 'ID Channel privat belum diisi.' };
  }

  try {
    return await withTelegramClient(async (client) => {
      const entity = await resolveChannelEntity(client, chatId);
      const channelTitle =
        (entity as Api.Channel).title || input.label || chatId;

      const sent = await client.sendMessage(entity, {
        message: `Uji koneksi Buku Kerja Guru PAUD berhasil terhubung ke channel arsip privat "${channelTitle}" (${new Date().toLocaleString('id-ID')}).`,
      });

      return {
        ok: true,
        channelTitle,
        messageId: sent.id,
        message: `Pesan uji coba berhasil terkirim ke "${channelTitle}" (ID pesan #${sent.id}).`,
      };
    });
  } catch (error) {
    return {
      ok: false,
      message: formatTelegramError(error),
    };
  }
}

export async function ensureDefaultTelegramChannel(): Promise<{
  channel: TelegramChannelConfig;
  autoCreated: boolean;
  autoPicked: boolean;
} | null> {
  const cfg = getEffectiveTelegramConfig();
  if (!cfg.apiId || !cfg.apiHash || !cfg.stringSession) {
    return null;
  }

  if (cfg.channels.length > 0) {
    const preferred = cfg.channels.find((c) => c.isDefault) || cfg.channels[0];
    return {
      channel: preferred,
      autoCreated: false,
      autoPicked: false,
    };
  }

  if (ensureChannelPromise) {
    return ensureChannelPromise;
  }

  ensureChannelPromise = (async () => {
    const latest = getEffectiveTelegramConfig();
    if (!latest.apiId || !latest.apiHash || !latest.stringSession) {
      return null;
    }
    if (latest.channels.length > 0) {
      const preferred = latest.channels.find((c) => c.isDefault) || latest.channels[0];
      return {
        channel: preferred,
        autoCreated: false,
        autoPicked: false,
      };
    }

    const dialogs = await listUserPrivateChannels();
    const matched = dialogs.find((d) => {
      const lower = d.title.trim().toLowerCase();
      return (
        d.isPrivate &&
        (lower === 'arsip buku kerja paud' ||
          lower.includes('arsip buku kerja paud') ||
          lower === 'arsip paud')
      );
    });

    if (matched) {
      const picked: TelegramChannelConfig = {
        id: crypto.randomUUID(),
        label: matched.title,
        chatId: matched.chatId,
        accessHash: matched.accessHash,
        categories: [],
        isDefault: true,
      };
      const savedList = await updateTelegramChannelsConfig([picked]);
      return {
        channel: savedList[0] || picked,
        autoCreated: false,
        autoPicked: true,
      };
    }

    const created = await createPrivateChannel({
      title: DEFAULT_AUTO_CHANNEL_TITLE,
      about: 'Arsip privat otomatis foto kegiatan, modul ajar, dan rapor Buku Kerja Guru PAUD',
      isDefault: true,
    });
    return {
      channel: created.channel,
      autoCreated: true,
      autoPicked: false,
    };
  })();

  try {
    return await ensureChannelPromise;
  } finally {
    ensureChannelPromise = null;
  }
}

export async function deleteLocalUploadFile(localPath?: string | null): Promise<void> {
  if (!localPath || localPath.startsWith('sample:')) return;
  const safeName = path.basename(localPath);
  if (!safeName || safeName === '.' || safeName === '..') return;
  const fullPath = path.resolve(LOCAL_UPLOADS_DIR, safeName);
  if (!fullPath.startsWith(`${LOCAL_UPLOADS_DIR}${path.sep}`)) return;
  await fs.unlink(fullPath).catch(() => {});
}

export interface UploadedStorageResult {
  storageProvider: 'telegram' | 'preview_local';
  telegramFileId: string | null;
  telegramMessageId: number | null;
  telegramChannelId: string | null;
  telegramChannelLabel: string | null;
  localPath: string | null;
}

export async function storeFileToCloudOrLocal(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  caption?: string;
  category?: FileCategory;
  channelId?: string | null;
}): Promise<UploadedStorageResult> {
  if (hasTelegramSession()) {
    let targetChannel = resolveTargetChannel(params.channelId, params.category);
    if (!targetChannel) {
      const provisioned = await ensureDefaultTelegramChannel();
      targetChannel = provisioned?.channel ?? null;
    }
    if (!targetChannel) {
      throw new Error(
        'Akun Telegram terhubung, tetapi channel arsip privat belum tersedia untuk menerima unggahan.'
      );
    }

    try {
      const isImage = params.mimeType.startsWith('image/');
      const categoryTag = params.category ? `#${params.category}` : '#dokumen_pembelajaran';
      const fullCaption = `${categoryTag}${params.caption ? ` ${params.caption}` : ''}`.slice(
        0,
        1000
      );

      const sent = await withTelegramClient(async (client) => {
        const entity = await resolveChannelEntity(client, targetChannel!.chatId);

        const sendWithMode = async (forceDocument: boolean) => {
          const customFile = new tgClient.uploads.CustomFile(
            params.fileName,
            params.buffer.length,
            '',
            params.buffer
          );
          return client.sendFile(entity, {
            file: customFile,
            caption: fullCaption,
            forceDocument,
          });
        };

        try {
          return await sendWithMode(!isImage);
        } catch (sendErr) {
          const rawErr =
            (sendErr as { errorMessage?: string; message?: string })?.errorMessage ||
            (sendErr instanceof Error ? sendErr.message : String(sendErr));
          if (
            isImage &&
            (rawErr.includes('PHOTO_INVALID_DIMENSIONS') ||
              rawErr.includes('IMAGE_PROCESS_FAILED') ||
              rawErr.includes('PHOTO_EXT_INVALID'))
          ) {
            return await sendWithMode(true);
          }
          throw sendErr;
        }
      });

      return {
        storageProvider: 'telegram',
        telegramFileId: `mtproto:${targetChannel.chatId}:${sent.id}`,
        telegramMessageId: sent.id,
        telegramChannelId: targetChannel.chatId,
        telegramChannelLabel: targetChannel.label,
        localPath: null,
      };
    } catch (error) {
      throw new Error(formatTelegramError(error));
    }
  }

  await fs.mkdir(LOCAL_UPLOADS_DIR, { recursive: true });
  const safeBase = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniqueName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeBase}`;
  const fullPath = path.join(LOCAL_UPLOADS_DIR, uniqueName);
  await fs.writeFile(fullPath, params.buffer);

  return {
    storageProvider: 'preview_local',
    telegramFileId: null,
    telegramMessageId: null,
    telegramChannelId: null,
    telegramChannelLabel: null,
    localPath: uniqueName,
  };
}

export async function fetchStoredFileBuffer(params: {
  storageProvider: 'telegram' | 'preview_local';
  telegramFileId: string | null;
  telegramMessageId: number | null;
  telegramChannelId?: string | null;
  localPath: string | null;
}): Promise<{ buffer: Buffer; found: boolean }> {
  if (params.storageProvider === 'telegram') {
    let channelId = params.telegramChannelId?.trim() || '';
    let messageId = params.telegramMessageId;

    if ((!channelId || !messageId) && params.telegramFileId?.startsWith('mtproto:')) {
      const parts = params.telegramFileId.split(':');
      if (parts.length >= 3) {
        channelId = channelId || parts[1];
        messageId = messageId || Number(parts[2]);
      }
    }

    if (!channelId) {
      channelId = resolveTargetChannel(null)?.chatId || '';
    }

    if (!channelId || !messageId) {
      return { buffer: Buffer.alloc(0), found: false };
    }

    try {
      return await withTelegramClient(async (client) => {
        const entity = await resolveChannelEntity(client, channelId);
        const messages = await client.getMessages(entity, { ids: [messageId] });
        const targetMsg = messages?.[0];
        if (!targetMsg || !targetMsg.media) {
          return { buffer: Buffer.alloc(0), found: false };
        }
        const mediaResult = await client.downloadMedia(targetMsg, {});
        if (!mediaResult) {
          return { buffer: Buffer.alloc(0), found: false };
        }
        const buffer = Buffer.isBuffer(mediaResult)
          ? mediaResult
          : Buffer.from(mediaResult as unknown as ArrayBuffer);
        return { buffer, found: buffer.length > 0 };
      });
    } catch {
      return { buffer: Buffer.alloc(0), found: false };
    }
  }

  if (params.localPath && !params.localPath.startsWith('sample:')) {
    const safeName = path.basename(params.localPath);
    const fullPath = path.join(LOCAL_UPLOADS_DIR, safeName);
    try {
      const buffer = await fs.readFile(fullPath);
      return { buffer, found: true };
    } catch {
      return { buffer: Buffer.alloc(0), found: false };
    }
  }

  return { buffer: Buffer.alloc(0), found: false };
}

function detectCategoryFromText(text: string): FileCategory {
  const lower = text.toLowerCase();
  for (const cat of VALID_CATEGORIES) {
    if (lower.includes(`#${cat}`)) return cat;
  }
  if (lower.includes('rapor')) return 'ekspor_rapor';
  if (lower.includes('modul') || lower.includes('rpph')) return 'ekspor_modul';
  if (lower.includes('karya')) return 'hasil_karya';
  if (lower.includes('berseri')) return 'foto_berseri';
  return 'dokumen_pembelajaran';
}

export interface SyncedTelegramFileMeta {
  category: FileCategory;
  fileName: string;
  mimeType: string;
  fileSize: number;
  telegramFileId: string;
  telegramMessageId: number;
  telegramChannelId: string;
  telegramChannelLabel: string;
  caption: string;
  createdAt: string;
}

export async function fetchChannelMediaHistory(params: {
  channelId: string;
  limit?: number;
}): Promise<SyncedTelegramFileMeta[]> {
  const cfg = getEffectiveTelegramConfig();
  const targetChannel =
    cfg.channels.find((c) => c.id === params.channelId || c.chatId === params.channelId) ||
    resolveTargetChannel(params.channelId);

  if (!targetChannel) {
    throw new Error('Channel privat tujuan belum dipilih atau belum terdaftar.');
  }

  try {
    const messages = await withTelegramClient(async (client) => {
      const entity = await resolveChannelEntity(client, targetChannel.chatId);
      return client.getMessages(entity, { limit: Math.min(params.limit || 60, 100) });
    });

    const items: SyncedTelegramFileMeta[] = [];
    for (const msg of messages) {
      if (!msg || !msg.media) continue;

      const rawCaption = (msg.message || '').trim();
      const cleanedCaption = rawCaption.replace(/#[a-z0-9_]+/gi, '').trim();
      const category = detectCategoryFromText(rawCaption);
      const createdAt = msg.date ? new Date(msg.date * 1000).toISOString() : new Date().toISOString();

      if (msg.media instanceof Api.MessageMediaPhoto && msg.media.photo instanceof Api.Photo) {
        const photo = msg.media.photo;
        const sizes = photo.sizes || [];
        const largest = sizes[sizes.length - 1] as { size?: number } | undefined;
        items.push({
          category: category === 'dokumen_pembelajaran' ? 'foto_anak' : category,
          fileName: `foto_telegram_${msg.id}.jpg`,
          mimeType: 'image/jpeg',
          fileSize: Number(largest?.size || 0),
          telegramFileId: `mtproto:${targetChannel.chatId}:${msg.id}`,
          telegramMessageId: msg.id,
          telegramChannelId: targetChannel.chatId,
          telegramChannelLabel: targetChannel.label,
          caption: cleanedCaption || `Foto arsip #${msg.id} (${targetChannel.label})`,
          createdAt,
        });
        continue;
      }

      if (msg.media instanceof Api.MessageMediaDocument && msg.media.document instanceof Api.Document) {
        const doc = msg.media.document;
        const filenameAttr = doc.attributes?.find(
          (a): a is Api.DocumentAttributeFilename => a instanceof Api.DocumentAttributeFilename
        );
        const fileName = filenameAttr?.fileName || `dokumen_telegram_${msg.id}`;
        items.push({
          category,
          fileName,
          mimeType: doc.mimeType || 'application/octet-stream',
          fileSize: Number(doc.size || 0),
          telegramFileId: `mtproto:${targetChannel.chatId}:${msg.id}`,
          telegramMessageId: msg.id,
          telegramChannelId: targetChannel.chatId,
          telegramChannelLabel: targetChannel.label,
          caption: cleanedCaption || fileName,
          createdAt,
        });
      }
    }

    return items;
  } catch (error) {
    throw new Error(formatTelegramError(error));
  }
}
