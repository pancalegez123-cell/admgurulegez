import 'dotenv/config';
import fs from 'node:fs/promises';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  batchDeleteStudents,
  batchUpdateStudentsStatus,
  bulkUpsertStudents,
  clearTelegramCloudSessionBackup,
  deleteAssessmentById,
  deleteMediaFileById,
  deleteModuleById,
  deleteStudentById,
  deleteWorshipItemById,
  getAiCloudBackup,
  getMediaFileById,
  getSupabaseAnonKey,
  getSupabaseUrl,
  getTelegramCloudBackup,
  getWorkspaceSnapshot,
  insertMediaFile,
  isEligibleLocalUploadForTelegram,
  isSupabaseConfigured,
  listPendingLocalMediaFiles,
  markMediaFileUploadedToTelegram,
  resolveOwnerContext,
  restoreLatestCloudConfigsOnBoot,
  saveAiCloudBackup,
  saveAttendanceBatch,
  saveTelegramCloudBackup,
  saveWorshipRecordsBatch,
  syncMediaFilesFromChannel,
  testSupabaseConnection,
  updateTeacherProfile,
  upsertAssessment,
  upsertModule,
  upsertSemesterReport,
  upsertStudent,
  upsertWorshipItem,
  type TelegramBackupStatus,
} from './server/store.ts';
import {
  completeTelegramPhoneLogin,
  connectWithStringSession,
  createPrivateChannel,
  deleteLocalUploadFile,
  disconnectTelegramSession,
  ensureDefaultTelegramChannel,
  ensureLiveTelegramConnection,
  fetchChannelMediaHistory,
  fetchStoredFileBuffer,
  hasTelegramSession,
  isTelegramConfigured,
  listUserPrivateChannels,
  startTelegramPhoneLogin,
  storeFileToCloudOrLocal,
  testSendToChannel,
} from './server/telegram.ts';
import {
  getEffectiveAiConfig,
  getEffectiveTelegramConfig,
  getPublicConnectionSettings,
  restoreAiConfigFromBackup,
  restoreTelegramConfigFromBackup,
  updateAiConfig,
  updateSupabaseConfig,
  updateTelegramAuthConfig,
  updateTelegramChannelsConfig,
  validateHttpsUrl,
} from './server/config.ts';
import {
  generateModulAjarDraft,
  generateRaporNarasiDraft,
  isGeminiConfigured,
  testAiProviderEntry,
} from './server/gemini.ts';
import {
  buildBiodataMergeData,
  buildExportFileName,
  buildModulMergeData,
  buildRaporMergeData,
  buildRosterDocxBuffer,
  buildTemplatePreviewBuffer,
  createZipArchive,
  getActiveTemplateBuffer,
  isValidTemplateType,
  listDocxTemplates,
  reformatCustomDocxTemplate,
  renderTemplateWithData,
  resetCustomDocxTemplate,
  saveCustomDocxTemplate,
  syncPembelajaranMendalamFromActiveRapor,
  type DocxImageAsset,
} from './server/docxEngine.ts';
import type {
  AiBackupStatus,
  AiFailoverMode,
  AiProviderKeyInput,
  AiProviderType,
  FileCategory,
  LessonModule,
  MediaFileRecord,
  SemesterReport,
  Student,
  TelegramChannelConfig,
  TelegramMigrationSummary,
  WorshipAchievement,
  WorshipCategory,
} from './src/types/paud.ts';

interface ContextRequest extends Request {
  ownerContext?: {
    ownerId: string;
    email: string;
    accessToken?: string;
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

async function requireOwner(req: ContextRequest, res: Response, next: NextFunction) {
  try {
    req.ownerContext = await resolveOwnerContext(req.headers.authorization);
    next();
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      res.status(401).json({ error: 'Sesi masuk belum valid. Silakan masuk kembali.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memverifikasi sesi pengguna.' });
  }
}

async function requireSettingsAccess(req: ContextRequest, res: Response, next: NextFunction) {
  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();
  const authRequired = Boolean(isSupabaseConfigured() && supabaseUrl && supabaseAnonKey);
  if (!authRequired) {
    next();
    return;
  }
  await requireOwner(req, res, next);
}

const activeMigrationPromises = new Map<string, Promise<TelegramMigrationSummary>>();

async function migratePendingLocalFilesToTelegram(ownerCtx: {
  ownerId: string;
  email: string;
  accessToken?: string;
}): Promise<TelegramMigrationSummary> {
  const existingPromise = activeMigrationPromises.get(ownerCtx.ownerId);
  if (existingPromise) {
    return existingPromise;
  }

  const runPromise = (async (): Promise<TelegramMigrationSummary> => {
    const emptySummary: TelegramMigrationSummary = {
      attemptedCount: 0,
      pushedCount: 0,
      failedCount: 0,
      updatedFiles: [],
      errors: [],
      autoCreatedChannelLabel: null,
      autoPickedChannelLabel: null,
    };

    if (!hasTelegramSession()) {
      return emptySummary;
    }

    const ensured = await ensureDefaultTelegramChannel();
    if (!ensured) {
      return emptySummary;
    }

    const pending = await listPendingLocalMediaFiles(
      ownerCtx.ownerId,
      ownerCtx.email,
      ownerCtx.accessToken
    );

    const chronological = [...pending].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const updatedFiles: MediaFileRecord[] = [];
    const errors: Array<{ fileId: string; fileName: string; message: string }> = [];

    for (const item of chronological) {
      try {
        const { buffer, found } = await fetchStoredFileBuffer({
          storageProvider: 'preview_local',
          telegramFileId: null,
          telegramMessageId: null,
          localPath: item.localPath,
        });

        if (!found || buffer.length === 0) {
          errors.push({
            fileId: item.id,
            fileName: item.fileName,
            message: `Isi berkas lokal "${item.fileName}" tidak ditemukan di penyimpanan server.`,
          });
          continue;
        }

        const stored = await storeFileToCloudOrLocal({
          buffer,
          fileName: item.fileName,
          mimeType: item.mimeType || 'application/octet-stream',
          caption: item.caption || item.fileName,
          category: item.category,
        });

        if (
          stored.storageProvider !== 'telegram' ||
          !stored.telegramFileId ||
          !stored.telegramMessageId ||
          !stored.telegramChannelId
        ) {
          errors.push({
            fileId: item.id,
            fileName: item.fileName,
            message: `Pengiriman "${item.fileName}" belum menghasilkan ID pesan Telegram.`,
          });
          continue;
        }

        const updatedRecord = await markMediaFileUploadedToTelegram(
          ownerCtx.ownerId,
          ownerCtx.email,
          {
            fileId: item.id,
            telegramFileId: stored.telegramFileId,
            telegramMessageId: stored.telegramMessageId,
            telegramChannelId: stored.telegramChannelId,
            telegramChannelLabel: stored.telegramChannelLabel || ensured.channel.label,
          },
          ownerCtx.accessToken
        );

        await deleteLocalUploadFile(item.localPath);
        if (updatedRecord) {
          updatedFiles.push(updatedRecord);
        }
      } catch (err) {
        errors.push({
          fileId: item.id,
          fileName: item.fileName,
          message: err instanceof Error ? err.message : 'Gagal mengirim berkas ke Telegram.',
        });
      }
    }

    return {
      attemptedCount: chronological.length,
      pushedCount: updatedFiles.length,
      failedCount: errors.length,
      updatedFiles,
      errors,
      autoCreatedChannelLabel: ensured.autoCreated ? ensured.channel.label : null,
      autoPickedChannelLabel: ensured.autoPicked ? ensured.channel.label : null,
    };
  })();

  activeMigrationPromises.set(ownerCtx.ownerId, runPromise);
  try {
    return await runPromise;
  } finally {
    activeMigrationPromises.delete(ownerCtx.ownerId);
  }
}

async function runAutoSyncAfterTelegramConnect(
  req: ContextRequest
): Promise<TelegramMigrationSummary | null> {
  if (!hasTelegramSession()) return null;
  try {
    const ownerCtx =
      req.ownerContext ??
      (await resolveOwnerContext(req.headers.authorization).catch(() => null));
    if (!ownerCtx) {
      await ensureDefaultTelegramChannel();
      return null;
    }
    return await migratePendingLocalFilesToTelegram(ownerCtx);
  } catch (err) {
    return {
      attemptedCount: 0,
      pushedCount: 0,
      failedCount: 1,
      updatedFiles: [],
      errors: [
        {
          fileId: 'channel-init',
          fileName: 'Channel Arsip Telegram',
          message:
            err instanceof Error
              ? err.message
              : 'Gagal menyiapkan channel arsip atau mengirim antrean lokal.',
        },
      ],
      autoCreatedChannelLabel: null,
      autoPickedChannelLabel: null,
    };
  }
}

async function syncTelegramConfigToCloudIfAuthenticated(
  req: ContextRequest
): Promise<TelegramBackupStatus | undefined> {
  if (!isSupabaseConfigured()) {
    return {
      enabled: false,
      hasCloudSession: false,
      cloudChannelsCount: 0,
      storageMode: 'local_only',
      message: 'Mode preview lokal aktif. Cadangan cloud Supabase nonaktif.',
    };
  }
  try {
    const ownerCtx =
      req.ownerContext ??
      (await resolveOwnerContext(req.headers.authorization).catch(() => null));
    if (!ownerCtx) return undefined;
    const tg = getEffectiveTelegramConfig();
    return await saveTelegramCloudBackup(
      ownerCtx.ownerId,
      ownerCtx.email,
      {
        apiId: tg.apiIdRaw,
        apiHash: tg.apiHash,
        stringSession: tg.stringSession,
        accountLabel: tg.accountLabel,
        autoConnectOnBoot: tg.autoConnectOnBoot,
        channels: tg.channels,
      },
      ownerCtx.accessToken
    );
  } catch (err) {
    console.warn('Telegram cloud backup sync warning:', err instanceof Error ? err.message : err);
    return undefined;
  }
}

async function restoreTelegramConfigFromCloudIfNeeded(ownerCtx?: {
  ownerId: string;
  email: string;
  accessToken?: string;
}): Promise<{ restored: boolean; backupStatus?: TelegramBackupStatus }> {
  if (!ownerCtx || !isSupabaseConfigured()) {
    return { restored: false };
  }
  try {
    const { backup, status } = await getTelegramCloudBackup(ownerCtx.ownerId, ownerCtx.accessToken);
    if (!backup) {
      return { restored: false, backupStatus: status };
    }
    const effective = getEffectiveTelegramConfig();
    const needsRestore =
      !hasTelegramSession() ||
      effective.channels.length === 0 ||
      !effective.apiIdRaw ||
      !effective.apiHash;
    if (!needsRestore) {
      return { restored: false, backupStatus: status };
    }
    const restored = await restoreTelegramConfigFromBackup(backup);
    if (restored && hasTelegramSession() && getEffectiveTelegramConfig().autoConnectOnBoot) {
      void ensureLiveTelegramConnection().catch(() => {});
    }
    return { restored, backupStatus: status };
  } catch (err) {
    console.warn('Telegram cloud backup restore warning:', err instanceof Error ? err.message : err);
    return { restored: false };
  }
}

async function syncAiConfigToCloudIfAuthenticated(
  req: ContextRequest
): Promise<AiBackupStatus | undefined> {
  if (!isSupabaseConfigured()) {
    return {
      enabled: false,
      cloudEntriesCount: 0,
      storageMode: 'local_only',
      message: 'Mode preview lokal aktif. Pengaturan AI disimpan di server lokal.',
    };
  }
  try {
    const ownerCtx =
      req.ownerContext ??
      (await resolveOwnerContext(req.headers.authorization).catch(() => null));
    if (!ownerCtx) return undefined;
    return await saveAiCloudBackup(
      ownerCtx.ownerId,
      ownerCtx.email,
      getEffectiveAiConfig(),
      ownerCtx.accessToken
    );
  } catch (err) {
    console.warn('AI cloud backup sync warning:', err instanceof Error ? err.message : err);
    return undefined;
  }
}

async function restoreAiConfigFromCloudIfNeeded(ownerCtx?: {
  ownerId: string;
  email: string;
  accessToken?: string;
}): Promise<{ restored: boolean; aiBackupStatus?: AiBackupStatus }> {
  if (!ownerCtx || !isSupabaseConfigured()) {
    return { restored: false };
  }
  try {
    const { backup, status } = await getAiCloudBackup(ownerCtx.ownerId, ownerCtx.accessToken);
    if (!backup) {
      return { restored: false, aiBackupStatus: status };
    }
    const currentAi = getEffectiveAiConfig();
    if (currentAi.entries.length > 0) {
      return { restored: false, aiBackupStatus: status };
    }
    const restored = await restoreAiConfigFromBackup(backup);
    return { restored, aiBackupStatus: status };
  } catch (err) {
    console.warn('AI cloud backup restore warning:', err instanceof Error ? err.message : err);
    return { restored: false };
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // Integration readiness flags (never exposes server secrets)
  app.get('/api/status', (_req, res) => {
    const supabaseUrl = getSupabaseUrl();
    const supabaseAnonKey = getSupabaseAnonKey();
    const authRequired = Boolean(isSupabaseConfigured() && supabaseUrl && supabaseAnonKey);
    const tg = getEffectiveTelegramConfig();
    res.json({
      supabaseConfigured: isSupabaseConfigured(),
      telegramConfigured: isTelegramConfigured(),
      telegramHasSession: hasTelegramSession(),
      geminiConfigured: isGeminiConfigured(),
      authRequired,
      ...(authRequired ? { supabaseUrl, supabaseAnonKey } : {}),
      telegramChannels: tg.channels.map((ch) => ({
        id: ch.id,
        label: ch.label,
        chatId: ch.chatId,
        categories: ch.categories,
        isDefault: ch.isDefault,
      })),
    });
  });

  // Server Connection Settings (Supabase, Telegram MTProto & Multi-AI Keys)
  app.get('/api/settings/connections', requireSettingsAccess, async (req: ContextRequest, res) => {
    const [{ backupStatus }, { aiBackupStatus }] = await Promise.all([
      restoreTelegramConfigFromCloudIfNeeded(req.ownerContext),
      restoreAiConfigFromCloudIfNeeded(req.ownerContext),
    ]);
    res.json(getPublicConnectionSettings(backupStatus, aiBackupStatus));
  });

  app.put('/api/settings/ai', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      const { failoverMode, useServerGeminiFallback, entries } = req.body as {
        failoverMode?: AiFailoverMode;
        useServerGeminiFallback?: boolean;
        entries?: AiProviderKeyInput[];
      };
      if (!Array.isArray(entries)) {
        res.status(400).json({ error: 'Format daftar kunci AI tidak valid.' });
        return;
      }

      await updateAiConfig({
        failoverMode,
        useServerGeminiFallback,
        entries,
      });

      const aiBackupStatus = await syncAiConfigToCloudIfAuthenticated(req);
      res.json(getPublicConnectionSettings(undefined, aiBackupStatus));
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan API AI.',
      });
    }
  });

  app.post('/api/settings/ai/test', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      await restoreAiConfigFromCloudIfNeeded(req.ownerContext);
      const { id, label, provider, model, baseUrl, apiKey } = req.body as {
        id?: string;
        label?: string;
        provider?: AiProviderType;
        model?: string;
        baseUrl?: string;
        apiKey?: string;
      };
      if (!provider) {
        res.status(400).json({ error: 'Provider AI wajib dipilih.' });
        return;
      }
      const result = await testAiProviderEntry({
        id,
        label,
        provider,
        model: model || '',
        baseUrl,
        apiKey,
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        ok: false,
        provider: 'gemini',
        model: '',
        latencyMs: 0,
        message: error instanceof Error ? error.message : 'Gagal menguji koneksi API AI.',
      });
    }
  });

  app.put('/api/settings/supabase', requireSettingsAccess, async (req, res) => {
    try {
      const { url, anonKey, serviceRoleKey, clearServiceRoleKey } = req.body as {
        url?: string;
        anonKey?: string;
        serviceRoleKey?: string;
        clearServiceRoleKey?: boolean;
      };

      if (!url?.trim() || !anonKey?.trim()) {
        res.status(400).json({ error: 'Supabase URL dan Anon Key wajib diisi.' });
        return;
      }
      const urlCheck = validateHttpsUrl(url);
      if (!urlCheck.valid || !urlCheck.normalized) {
        res.status(400).json({ error: urlCheck.error || 'URL Supabase tidak valid.' });
        return;
      }

      await updateSupabaseConfig({
        url: urlCheck.normalized,
        anonKey: anonKey.trim(),
        serviceRoleKey,
        clearServiceRoleKey,
      });

      res.json(getPublicConnectionSettings());
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan Supabase.',
      });
    }
  });

  app.post('/api/settings/supabase/test', requireSettingsAccess, async (req, res) => {
    try {
      const { url, anonKey, serviceRoleKey } = req.body as {
        url?: string;
        anonKey?: string;
        serviceRoleKey?: string;
      };
      const result = await testSupabaseConnection({ url, anonKey, serviceRoleKey });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        ok: false,
        authReachable: false,
        databaseReachable: false,
        tablesChecked: [],
        message: error instanceof Error ? error.message : 'Gagal menguji koneksi Supabase.',
      });
    }
  });

  app.put('/api/settings/telegram/credentials', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      const { apiId, apiHash } = req.body as { apiId?: string; apiHash?: string };
      if (!apiId?.trim() || !/^\d+$/.test(apiId.trim())) {
        res.status(400).json({ error: 'API ID Telegram harus berupa angka valid.' });
        return;
      }
      await updateTelegramAuthConfig({
        apiId: apiId.trim(),
        ...(apiHash?.trim() ? { apiHash: apiHash.trim() } : {}),
      });
      const backupStatus = await syncTelegramConfigToCloudIfAuthenticated(req);
      res.json(getPublicConnectionSettings(backupStatus));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan API ID/Hash Telegram.',
      });
    }
  });

  app.post('/api/settings/telegram/send-code', requireSettingsAccess, async (req, res) => {
    try {
      const { apiId, apiHash, phoneNumber } = req.body as {
        apiId?: string;
        apiHash?: string;
        phoneNumber?: string;
      };
      if (!phoneNumber?.trim()) {
        res.status(400).json({ error: 'Nomor telepon Telegram wajib diisi.' });
        return;
      }
      const result = await startTelegramPhoneLogin({
        apiId,
        apiHash,
        phoneNumber,
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal mengirim kode OTP Telegram.',
      });
    }
  });

  app.post('/api/settings/telegram/verify-code', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      const { loginToken, phoneCode, password } = req.body as {
        loginToken?: string;
        phoneCode?: string;
        password?: string;
      };
      if (!loginToken || !phoneCode?.trim()) {
        res.status(400).json({ error: 'Token sesi dan kode OTP wajib diisi.' });
        return;
      }
      const result = await completeTelegramPhoneLogin({
        loginToken,
        phoneCode,
        password,
      });
      let backupStatus = result.ok
        ? await syncTelegramConfigToCloudIfAuthenticated(req)
        : undefined;
      const migration = result.ok ? await runAutoSyncAfterTelegramConnect(req) : null;
      if (
        result.ok &&
        migration &&
        (migration.autoCreatedChannelLabel || migration.autoPickedChannelLabel)
      ) {
        backupStatus = (await syncTelegramConfigToCloudIfAuthenticated(req)) ?? backupStatus;
      }
      res.json({
        ...result,
        migration,
        settings: getPublicConnectionSettings(backupStatus),
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Verifikasi OTP Telegram gagal.',
      });
    }
  });

  app.post('/api/settings/telegram/session', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      await restoreTelegramConfigFromCloudIfNeeded(req.ownerContext);
      const { apiId, apiHash, stringSession } = req.body as {
        apiId?: string;
        apiHash?: string;
        stringSession?: string;
      };
      if (!stringSession?.trim()) {
        res.status(400).json({ error: 'String Session wajib diisi.' });
        return;
      }
      const result = await connectWithStringSession({
        apiId,
        apiHash,
        stringSession,
      });
      let backupStatus = result.ok
        ? await syncTelegramConfigToCloudIfAuthenticated(req)
        : undefined;
      const migration = result.ok ? await runAutoSyncAfterTelegramConnect(req) : null;
      if (
        result.ok &&
        migration &&
        (migration.autoCreatedChannelLabel || migration.autoPickedChannelLabel)
      ) {
        backupStatus = (await syncTelegramConfigToCloudIfAuthenticated(req)) ?? backupStatus;
      }
      res.json({
        ...result,
        migration,
        settings: getPublicConnectionSettings(backupStatus),
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'String Session Telegram tidak valid.',
      });
    }
  });

  app.get('/api/settings/telegram/session/export', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      if (!hasTelegramSession() && req.ownerContext) {
        await restoreTelegramConfigFromCloudIfNeeded(req.ownerContext);
      }
      const tg = getEffectiveTelegramConfig();
      if (!tg.stringSession) {
        res.status(404).json({ error: 'Belum ada String Session Telegram aktif.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        stringSession: tg.stringSession,
        accountLabel: tg.accountLabel,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengambil String Session.',
      });
    }
  });

  app.post('/api/settings/telegram/disconnect', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      await disconnectTelegramSession();
      let backupStatus: TelegramBackupStatus | undefined;
      if (isSupabaseConfigured()) {
        const ownerCtx =
          req.ownerContext ??
          (await resolveOwnerContext(req.headers.authorization).catch(() => null));
        if (ownerCtx) {
          backupStatus = await clearTelegramCloudSessionBackup(
            ownerCtx.ownerId,
            ownerCtx.accessToken
          );
        }
      }
      res.json(getPublicConnectionSettings(backupStatus));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memutuskan sesi Telegram.',
      });
    }
  });

  app.post('/api/settings/telegram/reconnect', requireSettingsAccess, async (_req, res) => {
    try {
      const result = await ensureLiveTelegramConnection();
      res.status(result.ok ? 200 : 400).json({
        ...result,
        settings: getPublicConnectionSettings(),
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        message:
          error instanceof Error ? error.message : 'Gagal menyegarkan koneksi Telegram.',
        settings: getPublicConnectionSettings(),
      });
    }
  });

  app.get('/api/settings/telegram/dialogs', requireSettingsAccess, async (_req, res) => {
    try {
      const channels = await listUserPrivateChannels();
      res.json({ channels });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal memuat daftar channel Telegram.',
      });
    }
  });

  app.post('/api/settings/telegram/channels/create', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      const { title, about, categories, isDefault } = req.body as {
        title?: string;
        about?: string;
        categories?: FileCategory[];
        isDefault?: boolean;
      };
      if (!title?.trim()) {
        res.status(400).json({ error: 'Nama channel privat baru wajib diisi.' });
        return;
      }
      const result = await createPrivateChannel({
        title,
        about,
        categories,
        isDefault,
      });
      const migration = await runAutoSyncAfterTelegramConnect(req);
      const backupStatus = await syncTelegramConfigToCloudIfAuthenticated(req);
      res.json({
        ...result,
        migration,
        settings: getPublicConnectionSettings(backupStatus),
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal membuat channel privat Telegram.',
      });
    }
  });

  app.put('/api/settings/telegram/channels', requireSettingsAccess, async (req: ContextRequest, res) => {
    try {
      const { channels } = req.body as { channels?: TelegramChannelConfig[] };
      if (!Array.isArray(channels)) {
        res.status(400).json({ error: 'Format daftar channel tidak valid.' });
        return;
      }
      const saved = await updateTelegramChannelsConfig(channels);
      const migration =
        saved.length > 0 && hasTelegramSession()
          ? await runAutoSyncAfterTelegramConnect(req)
          : null;
      const backupStatus = await syncTelegramConfigToCloudIfAuthenticated(req);
      res.json({
        settings: getPublicConnectionSettings(backupStatus),
        migration,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan daftar channel privat.',
      });
    }
  });

  app.post('/api/settings/telegram/channels/test', requireSettingsAccess, async (req, res) => {
    try {
      const { chatId, label } = req.body as { chatId?: string; label?: string };
      if (!chatId?.trim()) {
        res.status(400).json({ error: 'ID channel privat wajib dipilih atau diisi.' });
        return;
      }
      const result = await testSendToChannel({ chatId, label });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        ok: false,
        message: error instanceof Error ? error.message : 'Gagal menguji kirim pesan Telegram.',
      });
    }
  });

  app.post('/api/telegram/channels/sync', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { channelId, limit } = req.body as { channelId?: string; limit?: number };
      if (!channelId?.trim()) {
        res.status(400).json({ error: 'Pilih channel privat yang ingin disinkronkan.' });
        return;
      }
      const fetched = await fetchChannelMediaHistory({ channelId: channelId.trim(), limit });
      const result = await syncMediaFilesFromChannel(
        ctx.ownerId,
        ctx.email,
        fetched,
        ctx.accessToken
      );
      res.json({
        imported: result.imported,
        skippedCount: result.skippedCount,
        totalScanned: fetched.length,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal menyinkronkan berkas dari channel privat.',
      });
    }
  });

  app.post('/api/telegram/push-local', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      if (!hasTelegramSession()) {
        res.status(400).json({
          error:
            'Akun Telegram belum terhubung. Masuk ke Profil & Pengaturan -> Koneksi & Server untuk menghubungkan Telegram.',
        });
        return;
      }
      const summary = await migratePendingLocalFilesToTelegram(ctx);
      res.json(summary);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'Gagal mengirim antrean berkas lokal ke channel Telegram.',
      });
    }
  });

  // Full workspace bootstrap
  app.get('/api/workspace', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const [{ restored: telegramRestored }] = await Promise.all([
        restoreTelegramConfigFromCloudIfNeeded(ctx),
        restoreAiConfigFromCloudIfNeeded(ctx),
      ]);
      if (hasTelegramSession() && getEffectiveTelegramConfig().autoConnectOnBoot) {
        void ensureLiveTelegramConnection().catch(() => {});
      }
      let snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      if (telegramRestored) {
        snapshot = {
          ...snapshot,
          telegramRestored: true,
        };
      }
      if (
        hasTelegramSession() &&
        (getEffectiveTelegramConfig().channels.length === 0 ||
          snapshot.files.some(isEligibleLocalUploadForTelegram))
      ) {
        try {
          const migration = await migratePendingLocalFilesToTelegram(ctx);
          if (migration.autoCreatedChannelLabel || migration.autoPickedChannelLabel) {
            await syncTelegramConfigToCloudIfAuthenticated(req);
          }
          if (migration.updatedFiles.length > 0) {
            const updatedMap = new Map(migration.updatedFiles.map((f) => [f.id, f]));
            snapshot = {
              ...snapshot,
              files: snapshot.files.map((f) => updatedMap.get(f.id) ?? f),
              autoMigrationSummary: migration,
            };
          } else if (
            migration.autoCreatedChannelLabel ||
            migration.autoPickedChannelLabel ||
            migration.failedCount > 0
          ) {
            snapshot = {
              ...snapshot,
              autoMigrationSummary: migration,
            };
          }
        } catch (migrationErr) {
          console.warn('Auto-sync workspace Telegram skipped:', migrationErr);
        }
      }
      res.json(snapshot);
    } catch (error) {
      console.error('Workspace fetch error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memuat ruang kerja.',
      });
    }
  });

  // Profile
  app.put('/api/profile', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const updated = await updateTeacherProfile(ctx.ownerId, ctx.email, req.body, ctx.accessToken);
      res.json(updated);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memperbarui profil satuan.',
      });
    }
  });

  // Students
  app.post('/api/students', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      if (!req.body?.fullName || !req.body?.nickname) {
        res.status(400).json({ error: 'Nama lengkap dan nama panggilan anak wajib diisi.' });
        return;
      }
      const student = await upsertStudent(ctx.ownerId, ctx.email, req.body, ctx.accessToken);
      res.json(student);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan data anak.',
      });
    }
  });

  app.post('/api/students/import', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const rows = (req.body as { rows?: unknown })?.rows;
      if (!Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: 'Daftar data siswa yang akan diimpor kosong.' });
        return;
      }
      if (rows.length > 500) {
        res.status(400).json({ error: 'Maksimal 500 data anak per sekali impor.' });
        return;
      }

      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      const existingById = new Map(snapshot.students.map((s) => [s.id, s]));
      const existingByNipd = new Map(
        snapshot.students
          .filter((s) => s.nipd && s.nipd.trim())
          .map((s) => [s.nipd!.trim().toLowerCase(), s])
      );
      const existingByNik = new Map(
        snapshot.students
          .filter((s) => s.nik && s.nik.trim())
          .map((s) => [s.nik!.trim().toLowerCase(), s])
      );
      const existingByName = new Map(
        snapshot.students.map((s) => [s.fullName.trim().toLowerCase(), s])
      );

      const cleanStr = (val: unknown, maxLen = 200): string => {
        if (val == null) return '';
        return String(val).replace(/\s+/g, ' ').trim().slice(0, maxLen);
      };

      const sanitizedPayloads: Array<Record<string, unknown>> = [];
      let skippedCount = 0;

      for (const raw of rows) {
        if (!raw || typeof raw !== 'object') {
          skippedCount += 1;
          continue;
        }
        const item = raw as Record<string, unknown>;
        const action = cleanStr(item.action, 20).toLowerCase();
        if (action === 'skip') {
          skippedCount += 1;
          continue;
        }

        const fullName = cleanStr(item.fullName, 160);
        if (!fullName) {
          skippedCount += 1;
          continue;
        }

        const rawNick = cleanStr(item.nickname, 80);
        const nickname = rawNick || fullName.split(/\s+/)[0] || fullName;
        const genderRaw = cleanStr(item.gender, 20).toUpperCase();
        const gender: 'L' | 'P' =
          genderRaw === 'P' || genderRaw === 'PEREMPUAN' || genderRaw === 'PR' || genderRaw === 'W'
            ? 'P'
            : 'L';

        const nipd = cleanStr(item.nipd, 60);
        const nik = cleanStr(item.nik, 60);
        const requestedId = cleanStr(item.id, 120);

        let matchedExisting =
          (requestedId ? existingById.get(requestedId) : undefined) ||
          (nipd ? existingByNipd.get(nipd.toLowerCase()) : undefined) ||
          (nik ? existingByNik.get(nik.toLowerCase()) : undefined) ||
          existingByName.get(fullName.toLowerCase());

        if (action === 'create') {
          matchedExisting = undefined;
        }

        const pickField = (
          key: string & keyof Student,
          maxLen = 200,
          fallback = ''
        ): string => {
          const incoming = cleanStr(item[key], maxLen);
          if (incoming) return incoming;
          if (matchedExisting) {
            const prev = matchedExisting[key];
            if (typeof prev === 'string' && prev.trim()) return prev.trim();
          }
          return fallback;
        };

        const parentNameIncoming = cleanStr(item.parentName, 160);
        const fatherName = pickField('fatherName', 160);
        const motherName = pickField('motherName', 160);
        const resolvedParentName =
          parentNameIncoming ||
          (matchedExisting?.parentName?.trim() ?? '') ||
          fatherName ||
          motherName;

        sanitizedPayloads.push({
          id: matchedExisting?.id,
          fullName,
          nickname: rawNick || matchedExisting?.nickname || nickname,
          gender: item.gender ? gender : matchedExisting?.gender ?? gender,
          birthDate: pickField('birthDate', 30),
          ageGroup: pickField('ageGroup', 60, snapshot.profile.classGroup || '5-6 Tahun'),
          parentName: resolvedParentName,
          specialNotes: pickField('specialNotes', 400),
          photoFileId: matchedExisting?.photoFileId ?? null,
          nik,
          nipd,
          birthPlace: pickField('birthPlace', 100),
          religion: pickField('religion', 40, 'Islam'),
          childOrder: pickField('childOrder', 20),
          totalSiblings: pickField('totalSiblings', 20),
          fatherName,
          motherName,
          parentPhone: pickField('parentPhone', 40),
          fatherJob: pickField('fatherJob', 100),
          motherJob: pickField('motherJob', 100),
          parentAddress: pickField('parentAddress', 250),
          parentDistrict: pickField('parentDistrict', 100),
          parentCity: pickField('parentCity', 100),
          parentProvince: pickField('parentProvince', 100),
          parentPostalCode: pickField('parentPostalCode', 20),
          citizenship: pickField('citizenship', 20, 'WNI'),
          siblingsBiological: pickField('siblingsBiological', 15),
          siblingsStep: pickField('siblingsStep', 15),
          siblingsAdopted: pickField('siblingsAdopted', 15),
          homeLanguage: pickField('homeLanguage', 100),
          weightKg: pickField('weightKg', 20),
          heightCm: pickField('heightCm', 20),
          bloodType: pickField('bloodType', 10),
          pastIllnesses: pickField('pastIllnesses', 200),
          livingArrangement: pickField('livingArrangement', 60),
          distanceToSchool: pickField('distanceToSchool', 60),
          fatherEducation: pickField('fatherEducation', 80),
          motherEducation: pickField('motherEducation', 80),
          guardianName: pickField('guardianName', 160),
          guardianRelation: pickField('guardianRelation', 80),
          guardianEducation: pickField('guardianEducation', 80),
          guardianJob: pickField('guardianJob', 100),
          isActive:
            typeof item.isActive === 'boolean'
              ? item.isActive
              : matchedExisting?.isActive ?? true,
        });
      }

      if (sanitizedPayloads.length === 0) {
        res.status(400).json({ error: 'Tidak ada baris valid yang dipilih untuk disimpan.' });
        return;
      }

      const result = await bulkUpsertStudents(
        ctx.ownerId,
        ctx.email,
        sanitizedPayloads as unknown as Parameters<typeof bulkUpsertStudents>[2],
        ctx.accessToken
      );

      res.json({
        ...result,
        skippedCount,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengimpor data siswa secara massal.',
      });
    }
  });

  app.put('/api/students/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const student = await upsertStudent(
        ctx.ownerId,
        ctx.email,
        { ...req.body, id: String(req.params.id) },
        ctx.accessToken
      );
      res.json(student);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memperbarui data anak.',
      });
    }
  });

  app.delete('/api/students/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      await deleteStudentById(ctx.ownerId, ctx.email, String(req.params.id), ctx.accessToken);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus data anak.',
      });
    }
  });

  app.post('/api/students/batch-status', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { studentIds, isActive } = (req.body ?? {}) as {
        studentIds?: string[];
        isActive?: boolean;
      };
      if (!Array.isArray(studentIds) || studentIds.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu peserta didik terlebih dahulu.' });
        return;
      }
      if (typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Status aktif/nonaktif tidak valid.' });
        return;
      }
      const result = await batchUpdateStudentsStatus(
        ctx.ownerId,
        ctx.email,
        studentIds,
        isActive,
        ctx.accessToken
      );
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memperbarui status peserta didik secara massal.',
      });
    }
  });

  app.post('/api/students/batch-delete', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { studentIds } = (req.body ?? {}) as { studentIds?: string[] };
      if (!Array.isArray(studentIds) || studentIds.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu peserta didik yang ingin dihapus.' });
        return;
      }
      const result = await batchDeleteStudents(
        ctx.ownerId,
        ctx.email,
        studentIds,
        ctx.accessToken
      );
      res.json({ ok: true, deletedCount: result.deletedCount });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus peserta didik terpilih.',
      });
    }
  });

  // Attendance batch save per date
  app.put('/api/attendance/batch', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { date, entries } = req.body as {
        date?: string;
        entries?: Array<{ studentId: string; status: 'hadir' | 'izin' | 'sakit' | 'alpha'; arrivalNote: string }>;
      };
      if (!date || !Array.isArray(entries)) {
        res.status(400).json({ error: 'Tanggal dan daftar absensi wajib diisi.' });
        return;
      }
      const saved = await saveAttendanceBatch(ctx.ownerId, ctx.email, date, entries, ctx.accessToken);
      res.json(saved);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan absensi.',
      });
    }
  });

  // Lesson Modules
  app.post('/api/modules', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      if (!req.body?.title) {
        res.status(400).json({ error: 'Judul topik modul ajar wajib diisi.' });
        return;
      }
      const { module, moduleDailyStorageMode } = await upsertModule(
        ctx.ownerId,
        ctx.email,
        req.body,
        ctx.accessToken
      );
      res.setHeader('X-Module-Daily-Storage', moduleDailyStorageMode);
      res.json(module);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan modul ajar.',
      });
    }
  });

  app.put('/api/modules/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { module, moduleDailyStorageMode } = await upsertModule(
        ctx.ownerId,
        ctx.email,
        { ...req.body, id: String(req.params.id) },
        ctx.accessToken
      );
      res.setHeader('X-Module-Daily-Storage', moduleDailyStorageMode);
      res.json(module);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memperbarui modul ajar.',
      });
    }
  });

  app.delete('/api/modules/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      await deleteModuleById(ctx.ownerId, ctx.email, String(req.params.id), ctx.accessToken);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus modul ajar.',
      });
    }
  });

  // Assessments
  app.post('/api/assessments', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      if (!req.body?.studentId || !req.body?.title) {
        res.status(400).json({ error: 'Anak didik dan judul observasi wajib diisi.' });
        return;
      }
      const saved = await upsertAssessment(ctx.ownerId, ctx.email, req.body, ctx.accessToken);
      res.json(saved);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan asesmen.',
      });
    }
  });

  app.put('/api/assessments/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const saved = await upsertAssessment(
        ctx.ownerId,
        ctx.email,
        { ...req.body, id: String(req.params.id) },
        ctx.accessToken
      );
      res.json(saved);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memperbarui asesmen.',
      });
    }
  });

  app.delete('/api/assessments/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      await deleteAssessmentById(ctx.ownerId, ctx.email, String(req.params.id), ctx.accessToken);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus asesmen.',
      });
    }
  });

  // Semester Reports
  app.put('/api/reports', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      if (!req.body?.studentId || !req.body?.semester || !req.body?.academicYear) {
        res.status(400).json({ error: 'Data anak, semester, dan tahun ajaran wajib diisi.' });
        return;
      }
      const saved = await upsertSemesterReport(ctx.ownerId, ctx.email, req.body, ctx.accessToken);
      res.json(saved);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan rapor semester.',
      });
    }
  });

  // Jurnal Doa, Hafalan & Sholat
  app.post('/api/worship/items', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { category, title, targetNote, sortOrder, isActive } = req.body as {
        category?: string;
        title?: string;
        targetNote?: string;
        sortOrder?: number;
        isActive?: boolean;
      };
      if (category !== 'sholat' && category !== 'doa' && category !== 'hafalan') {
        res.status(400).json({ error: 'Kategori harus berupa Doa Harian, Hafalan, atau Sholat.' });
        return;
      }
      if (!title?.trim()) {
        res.status(400).json({ error: 'Nama kegiatan doa, hafalan, atau sholat wajib diisi.' });
        return;
      }
      const result = await upsertWorshipItem(
        ctx.ownerId,
        ctx.email,
        {
          category: category as WorshipCategory,
          title: title.trim(),
          targetNote: (targetNote ?? '').trim(),
          sortOrder: typeof sortOrder === 'number' ? sortOrder : undefined,
          isActive: isActive !== false,
        },
        ctx.accessToken
      );
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menambahkan kegiatan.';
      if (msg.includes('worship_items_category_check')) {
        res.status(400).json({
          error:
            "Tabel worship_items di Supabase perlu pembaruan constraint kategori 'hafalan'. Klik 'Panduan SQL Supabase' lalu jalankan perintah ALTER TABLE.",
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.put('/api/worship/items/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { category, title, targetNote, sortOrder, isActive } = req.body as {
        category?: string;
        title?: string;
        targetNote?: string;
        sortOrder?: number;
        isActive?: boolean;
      };
      if (category !== 'sholat' && category !== 'doa' && category !== 'hafalan') {
        res.status(400).json({ error: 'Kategori harus berupa Doa Harian, Hafalan, atau Sholat.' });
        return;
      }
      if (!title?.trim()) {
        res.status(400).json({ error: 'Nama kegiatan doa, hafalan, atau sholat wajib diisi.' });
        return;
      }
      const result = await upsertWorshipItem(
        ctx.ownerId,
        ctx.email,
        {
          id: String(req.params.id),
          category: category as WorshipCategory,
          title: title.trim(),
          targetNote: (targetNote ?? '').trim(),
          sortOrder: typeof sortOrder === 'number' ? sortOrder : undefined,
          isActive,
        },
        ctx.accessToken
      );
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memperbarui kegiatan.';
      if (msg.includes('worship_items_category_check')) {
        res.status(400).json({
          error:
            "Tabel worship_items di Supabase perlu pembaruan constraint kategori 'hafalan'. Klik 'Panduan SQL Supabase' lalu jalankan perintah ALTER TABLE.",
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/worship/items/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      await deleteWorshipItemById(ctx.ownerId, ctx.email, String(req.params.id), ctx.accessToken);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus kegiatan sholat/doa.',
      });
    }
  });

  app.put('/api/worship/records/batch', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { recordedDate, worshipItemId, semester, entries } = req.body as {
        recordedDate?: string;
        worshipItemId?: string;
        semester?: string;
        entries?: Array<{
          studentId?: string;
          achievement?: string | null;
          teacherNote?: string;
        }>;
      };

      if (!recordedDate || !/^\d{4}-\d{2}-\d{2}$/.test(recordedDate)) {
        res.status(400).json({ error: 'Tanggal jurnal tidak valid (gunakan format YYYY-MM-DD).' });
        return;
      }
      if (!worshipItemId?.trim()) {
        res.status(400).json({ error: 'Pilih kegiatan sholat atau doa terlebih dahulu.' });
        return;
      }
      if (!Array.isArray(entries)) {
        res.status(400).json({ error: 'Daftar penilaian anak didik wajib disertakan.' });
        return;
      }

      const validAchievements = new Set(['BB', 'MB', 'BSH', 'BSB']);
      const normalizedEntries: Array<{
        studentId: string;
        achievement: WorshipAchievement | null;
        teacherNote: string;
      }> = [];

      for (const item of entries) {
        if (!item?.studentId) {
          res.status(400).json({ error: 'Setiap entri penilaian harus memiliki ID anak didik.' });
          return;
        }
        const ach = item.achievement ? String(item.achievement) : null;
        if (ach !== null && !validAchievements.has(ach)) {
          res.status(400).json({ error: 'Nilai capaian harus BB, MB, BSH, atau BSB.' });
          return;
        }
        normalizedEntries.push({
          studentId: String(item.studentId),
          achievement: ach as WorshipAchievement | null,
          teacherNote: typeof item.teacherNote === 'string' ? item.teacherNote.trim() : '',
        });
      }

      const result = await saveWorshipRecordsBatch(
        ctx.ownerId,
        ctx.email,
        {
          recordedDate,
          worshipItemId: worshipItemId.trim(),
          semester: (semester || 'Semester 1 (Ganjil)').trim(),
          entries: normalizedEntries,
        },
        ctx.accessToken
      );
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan jurnal sholat & doa.',
      });
    }
  });

  const MAX_DOCX_IMAGE_BYTES = 8 * 1024 * 1024;

  const isSupportedDocxImageMime = (mimeType: string, fileName: string): boolean => {
    const m = mimeType.toLowerCase();
    const f = fileName.toLowerCase();
    return (
      m.includes('png') ||
      m.includes('jpeg') ||
      m.includes('jpg') ||
      f.endsWith('.png') ||
      f.endsWith('.jpg') ||
      f.endsWith('.jpeg')
    );
  };

  const SAMPLE_IMAGE_PATHS: Record<string, string> = {
    'sample:kolase-daun': path.resolve(
      process.cwd(),
      'src/assets/images/karya_anak_kolase_daun_1794752622326.jpg'
    ),
    'sample:balok-jembatan': path.resolve(
      process.cwd(),
      'src/assets/images/karya_anak_balok_jembatan_1794752623082.jpg'
    ),
  };

  const detectImageMimeFromBuffer = (buf: Buffer): 'image/png' | 'image/jpeg' | null => {
    if (buf.length <= 24 || buf.length > MAX_DOCX_IMAGE_BYTES) return null;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (isPng) return 'image/png';
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
    if (isJpg) return 'image/jpeg';
    return null;
  };

  const resolveSlotFileIds = (
    fileIds?: Array<string | null | undefined>,
    fallbackFileId?: string | null
  ): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    const raw = Array.isArray(fileIds) && fileIds.length > 0 ? fileIds : fallbackFileId ? [fallbackFileId] : [];
    for (const item of raw) {
      const id = typeof item === 'string' ? item.trim() : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= 3) break;
    }
    return out;
  };

  const resolveDocxImageListMap = async (params: {
    ownerId: string;
    email: string;
    accessToken?: string;
    specs: Array<{
      key: string;
      fileId?: string | null;
      fileIds?: Array<string | null | undefined>;
      maxWidthPx: number;
      maxHeightPx: number;
    }>;
  }): Promise<Record<string, DocxImageAsset[]>> => {
    const { ownerId, email, accessToken, specs } = params;
    const result: Record<string, DocxImageAsset[]> = {};
    const cache = new Map<string, { buffer: Buffer; mimeType: string } | null>();

    for (const spec of specs) {
      const targetIds = resolveSlotFileIds(spec.fileIds, spec.fileId);
      if (targetIds.length === 0) continue;

      const assets: DocxImageAsset[] = [];
      for (const fileId of targetIds) {
        let resolved = cache.get(fileId);
        if (resolved === undefined) {
          resolved = null;
          try {
            const record = await getMediaFileById(ownerId, email, fileId, accessToken);
            if (record && isSupportedDocxImageMime(record.mimeType || '', record.fileName || '')) {
              if (record.localPath && SAMPLE_IMAGE_PATHS[record.localPath]) {
                const sampleBuf = await fs.readFile(SAMPLE_IMAGE_PATHS[record.localPath]).catch(() => null);
                const mime = sampleBuf ? detectImageMimeFromBuffer(sampleBuf) : null;
                if (sampleBuf && mime) {
                  resolved = { buffer: sampleBuf, mimeType: mime };
                }
              } else {
                const fetched = await fetchStoredFileBuffer({
                  storageProvider: record.storageProvider,
                  telegramFileId: record.telegramFileId,
                  telegramMessageId: record.telegramMessageId,
                  telegramChannelId: record.telegramChannelId,
                  localPath: record.localPath,
                });
                const mime = fetched.found ? detectImageMimeFromBuffer(fetched.buffer) : null;
                if (fetched.found && mime) {
                  resolved = { buffer: fetched.buffer, mimeType: mime };
                }
              }
            }
          } catch {
            resolved = null;
          }
          cache.set(fileId, resolved);
        }

        if (resolved) {
          assets.push({
            buffer: resolved.buffer,
            mimeType: resolved.mimeType,
            maxWidthPx: spec.maxWidthPx,
            maxHeightPx: spec.maxHeightPx,
          });
        }
      }

      if (assets.length > 0) {
        result[spec.key] = assets;
      }
    }

    return result;
  };

  const parseBoolFlag = (val: unknown, fallback = true): boolean => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
      if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    }
    return fallback;
  };

  // DOCX Template Management & Mail Merge Export
  app.get('/api/templates', requireSettingsAccess, async (_req, res) => {
    try {
      const list = await listDocxTemplates();
      res.json(list);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal memuat daftar template DOCX.',
      });
    }
  });

  app.get('/api/templates/:type/download', requireSettingsAccess, async (req, res) => {
    try {
      const type = String(req.params.type);
      if (!isValidTemplateType(type)) {
        res.status(400).json({ error: 'Jenis template tidak dikenali.' });
        return;
      }
      const { buffer, fileName } = await getActiveTemplateBuffer(type);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
      res.send(buffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengunduh template DOCX.',
      });
    }
  });

  app.get('/api/templates/:type/preview', requireSettingsAccess, async (req, res) => {
    try {
      const type = String(req.params.type);
      if (!isValidTemplateType(type)) {
        res.status(400).json({ error: 'Jenis template tidak dikenali.' });
        return;
      }
      const mode = req.query.mode === 'raw' ? 'raw' : 'sample';
      let profileOverride = null;
      let previewImages: Record<string, DocxImageAsset[]> | undefined;

      if (mode === 'sample') {
        try {
          const ctx = await resolveOwnerContext(req.headers.authorization);
          const snap = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
          profileOverride = snap.profile;
          const isRaporType = type === 'rapor' || type === 'rapor_pm';
          const sampleReport = snap.reports[0];
          previewImages = await resolveDocxImageListMap({
            ownerId: ctx.ownerId,
            email: ctx.email,
            accessToken: ctx.accessToken,
            specs: [
              { key: 'logo_sekolah', fileId: snap.profile.logoFileId, maxWidthPx: 110, maxHeightPx: 110 },
              { key: 'kop_surat', fileId: snap.profile.letterheadFileId, maxWidthPx: 480, maxHeightPx: 110 },
              ...(isRaporType
                ? [
                    {
                      key: 'foto_agama',
                      fileIds: sampleReport?.photoAgamaFileIds,
                      fileId: sampleReport?.photoAgamaFileId,
                      maxWidthPx: 220,
                      maxHeightPx: 145,
                    },
                    {
                      key: 'foto_jati_diri',
                      fileIds: sampleReport?.photoJatiDiriFileIds,
                      fileId: sampleReport?.photoJatiDiriFileId,
                      maxWidthPx: 220,
                      maxHeightPx: 145,
                    },
                    {
                      key: 'foto_literasi_steam',
                      fileIds: sampleReport?.photoSteamFileIds,
                      fileId: sampleReport?.photoSteamFileId,
                      maxWidthPx: 220,
                      maxHeightPx: 145,
                    },
                    {
                      key: 'foto_p5',
                      fileIds: sampleReport?.photoP5FileIds,
                      fileId: sampleReport?.photoP5FileId,
                      maxWidthPx: 220,
                      maxHeightPx: 145,
                    },
                  ]
                : []),
            ],
          });
        } catch {
          profileOverride = null;
          previewImages = undefined;
        }
      }

      const { buffer, fileName, source } = await buildTemplatePreviewBuffer(
        type,
        mode,
        profileOverride,
        previewImages
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);
      res.setHeader('X-Template-Source', source);
      res.send(buffer);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal menyiapkan pratinjau template DOCX.',
      });
    }
  });

  app.post('/api/templates/rapor_pm/sync-from-rapor', requireSettingsAccess, async (_req, res) => {
    try {
      const info = await syncPembelajaranMendalamFromActiveRapor();
      res.json(info);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'Gagal menyalin desain dari template Rapor Kurikulum Merdeka.',
      });
    }
  });

  app.post(
    '/api/templates/:type/upload',
    requireSettingsAccess,
    upload.single('file'),
    async (req, res) => {
      try {
        const type = String(req.params.type);
        if (!isValidTemplateType(type)) {
          res.status(400).json({ error: 'Jenis template tidak dikenali.' });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: 'Pilih file template .docx terlebih dahulu.' });
          return;
        }
        const convertPlaceholders = parseBoolFlag(
          req.body?.convertPlaceholders ?? req.query?.convertPlaceholders,
          true
        );
        const applyFonts = parseBoolFlag(req.body?.applyFonts ?? req.query?.applyFonts, true);
        const info = await saveCustomDocxTemplate(
          type,
          req.file.buffer,
          req.file.originalname || `template_${type}.docx`,
          { convertPlaceholders, applyFonts }
        );
        res.json(info);
      } catch (error) {
        res.status(400).json({
          error: error instanceof Error ? error.message : 'Gagal memproses file template DOCX.',
        });
      }
    }
  );

  app.post('/api/templates/:type/reformat', requireSettingsAccess, async (req, res) => {
    try {
      const type = String(req.params.type);
      if (!isValidTemplateType(type)) {
        res.status(400).json({ error: 'Jenis template tidak dikenali.' });
        return;
      }
      const convertPlaceholders = parseBoolFlag(req.body?.convertPlaceholders, true);
      const applyFonts = parseBoolFlag(req.body?.applyFonts, true);
      const info = await reformatCustomDocxTemplate(type, { convertPlaceholders, applyFonts });
      res.json(info);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal mengonversi ulang template DOCX.',
      });
    }
  });

  app.delete('/api/templates/:type', requireSettingsAccess, async (req, res) => {
    try {
      const type = String(req.params.type);
      if (!isValidTemplateType(type)) {
        res.status(400).json({ error: 'Jenis template tidak dikenali.' });
        return;
      }
      const info = await resetCustomDocxTemplate(type);
      res.json(info);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengembalikan template bawaan.',
      });
    }
  });

  app.post('/api/export/rapor', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { studentId, reportDraft, archiveToTelegram, templateType } = req.body as {
        studentId?: string;
        reportDraft?: Partial<SemesterReport>;
        archiveToTelegram?: boolean;
        templateType?: string;
      };
      if (!studentId) {
        res.status(400).json({ error: 'ID anak didik wajib disertakan.' });
        return;
      }
      if (templateType && templateType !== 'rapor' && templateType !== 'rapor_pm') {
        res.status(400).json({ error: 'Varian template rapor tidak valid.' });
        return;
      }
      const resolvedTemplateType: 'rapor' | 'rapor_pm' =
        templateType === 'rapor_pm' ? 'rapor_pm' : 'rapor';

      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      const student = snapshot.students.find((s) => s.id === studentId);
      if (!student) {
        res.status(404).json({ error: 'Data anak didik tidak ditemukan.' });
        return;
      }

      const savedReport = snapshot.reports.find(
        (r) =>
          r.studentId === student.id &&
          r.semester === snapshot.profile.activeSemester &&
          r.academicYear === snapshot.profile.academicYear
      );
      const reportData = reportDraft ? { ...savedReport, ...reportDraft } : savedReport;

      const mergeData = buildRaporMergeData({
        profile: snapshot.profile,
        student,
        attendance: snapshot.attendance,
        assessments: snapshot.assessments,
        report: reportData,
        worshipItems: snapshot.worshipItems,
        worshipRecords: snapshot.worshipRecords,
      });

      const imageMap = await resolveDocxImageListMap({
        ownerId: ctx.ownerId,
        email: ctx.email,
        accessToken: ctx.accessToken,
        specs: [
          { key: 'logo_sekolah', fileId: snapshot.profile.logoFileId, maxWidthPx: 110, maxHeightPx: 110 },
          { key: 'kop_surat', fileId: snapshot.profile.letterheadFileId, maxWidthPx: 480, maxHeightPx: 110 },
          { key: 'foto_anak', fileId: student.photoFileId, maxWidthPx: 140, maxHeightPx: 170 },
          {
            key: 'foto_agama',
            fileIds: reportData?.photoAgamaFileIds,
            fileId: reportData?.photoAgamaFileId,
            maxWidthPx: 220,
            maxHeightPx: 145,
          },
          {
            key: 'foto_jati_diri',
            fileIds: reportData?.photoJatiDiriFileIds,
            fileId: reportData?.photoJatiDiriFileId,
            maxWidthPx: 220,
            maxHeightPx: 145,
          },
          {
            key: 'foto_literasi_steam',
            fileIds: reportData?.photoSteamFileIds,
            fileId: reportData?.photoSteamFileId,
            maxWidthPx: 220,
            maxHeightPx: 145,
          },
          {
            key: 'foto_p5',
            fileIds: reportData?.photoP5FileIds,
            fileId: reportData?.photoP5FileId,
            maxWidthPx: 220,
            maxHeightPx: 145,
          },
        ],
      });

      const docxBuffer = await renderTemplateWithData(resolvedTemplateType, mergeData, imageMap);
      const prefix = resolvedTemplateType === 'rapor_pm' ? 'rapor_pm' : 'rapor';
      const variantLabel =
        resolvedTemplateType === 'rapor_pm' ? 'Pembelajaran Mendalam' : 'Kurikulum Merdeka';
      const fileName = buildExportFileName(
        prefix,
        `${student.fullName}_${snapshot.profile.academicYear}`,
        'docx'
      );
      const mimeType =
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

      if (archiveToTelegram) {
        const stored = await storeFileToCloudOrLocal({
          buffer: docxBuffer,
          fileName,
          mimeType,
          caption: `Rapor ${variantLabel} (${snapshot.profile.activeSemester}) — ${student.fullName}`,
          category: 'ekspor_rapor',
        });
        const record = await insertMediaFile(
          ctx.ownerId,
          ctx.email,
          {
            studentId: student.id,
            moduleId: null,
            assessmentId: null,
            category: 'ekspor_rapor',
            fileName,
            mimeType,
            fileSize: docxBuffer.length,
            storageProvider: stored.storageProvider,
            telegramFileId: stored.telegramFileId,
            telegramMessageId: stored.telegramMessageId,
            telegramChannelId: stored.telegramChannelId,
            telegramChannelLabel: stored.telegramChannelLabel,
            localPath: stored.localPath,
            caption: `Rapor ${variantLabel} (${snapshot.profile.activeSemester}) — ${student.fullName}`,
          },
          ctx.accessToken
        );
        res.json({ file: record });
        return;
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
      res.send(docxBuffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengekspor dokumen rapor DOCX.',
      });
    }
  });

  app.get('/api/export/rapor/bulk', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const rawTemplateType = req.query.templateType ? String(req.query.templateType) : 'rapor';
      if (rawTemplateType !== 'rapor' && rawTemplateType !== 'rapor_pm') {
        res.status(400).json({ error: 'Varian template rapor tidak valid.' });
        return;
      }
      const resolvedTemplateType: 'rapor' | 'rapor_pm' =
        rawTemplateType === 'rapor_pm' ? 'rapor_pm' : 'rapor';

      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      if (snapshot.students.length === 0) {
        res.status(400).json({ error: 'Belum ada data anak didik di kelas ini.' });
        return;
      }

      const schoolImages = await resolveDocxImageListMap({
        ownerId: ctx.ownerId,
        email: ctx.email,
        accessToken: ctx.accessToken,
        specs: [
          { key: 'logo_sekolah', fileId: snapshot.profile.logoFileId, maxWidthPx: 110, maxHeightPx: 110 },
          { key: 'kop_surat', fileId: snapshot.profile.letterheadFileId, maxWidthPx: 480, maxHeightPx: 110 },
        ],
      });

      const entries: Array<{ fileName: string; buffer: Buffer }> = [];
      for (let i = 0; i < snapshot.students.length; i += 1) {
        const student = snapshot.students[i];
        const savedReport = snapshot.reports.find(
          (r) =>
            r.studentId === student.id &&
            r.semester === snapshot.profile.activeSemester &&
            r.academicYear === snapshot.profile.academicYear
        );
        const mergeData = buildRaporMergeData({
          profile: snapshot.profile,
          student,
          attendance: snapshot.attendance,
          assessments: snapshot.assessments,
          report: savedReport,
          worshipItems: snapshot.worshipItems,
          worshipRecords: snapshot.worshipRecords,
        });
        const studentImages = await resolveDocxImageListMap({
          ownerId: ctx.ownerId,
          email: ctx.email,
          accessToken: ctx.accessToken,
          specs: [
            { key: 'foto_anak', fileId: student.photoFileId, maxWidthPx: 140, maxHeightPx: 170 },
            {
              key: 'foto_agama',
              fileIds: savedReport?.photoAgamaFileIds,
              fileId: savedReport?.photoAgamaFileId,
              maxWidthPx: 220,
              maxHeightPx: 145,
            },
            {
              key: 'foto_jati_diri',
              fileIds: savedReport?.photoJatiDiriFileIds,
              fileId: savedReport?.photoJatiDiriFileId,
              maxWidthPx: 220,
              maxHeightPx: 145,
            },
            {
              key: 'foto_literasi_steam',
              fileIds: savedReport?.photoSteamFileIds,
              fileId: savedReport?.photoSteamFileId,
              maxWidthPx: 220,
              maxHeightPx: 145,
            },
            {
              key: 'foto_p5',
              fileIds: savedReport?.photoP5FileIds,
              fileId: savedReport?.photoP5FileId,
              maxWidthPx: 220,
              maxHeightPx: 145,
            },
          ],
        });
        const buffer = await renderTemplateWithData(resolvedTemplateType, mergeData, {
          ...schoolImages,
          ...studentImages,
        });
        const num = String(i + 1).padStart(2, '0');
        const prefix = resolvedTemplateType === 'rapor_pm' ? `${num}_rapor_pm` : `${num}_rapor`;
        entries.push({
          fileName: buildExportFileName(prefix, student.fullName, 'docx'),
          buffer,
        });
      }

      const zipBuffer = await createZipArchive(entries);
      const zipName = buildExportFileName(
        resolvedTemplateType === 'rapor_pm' ? 'rapor_pm_kelas' : 'rapor_kelas',
        `${snapshot.profile.classGroup}_${snapshot.profile.academicYear}`,
        'zip'
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(zipName)}"`);
      res.send(zipBuffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal membuat arsip ZIP rapor kelas.',
      });
    }
  });

  app.post('/api/export/modul', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { moduleId, moduleDraft, archiveToTelegram } = req.body as {
        moduleId?: string;
        moduleDraft?: Partial<LessonModule>;
        archiveToTelegram?: boolean;
      };

      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      const savedMod = moduleId ? snapshot.modules.find((m) => m.id === moduleId) : undefined;
      const modData: Partial<LessonModule> = moduleDraft
        ? { ...savedMod, ...moduleDraft }
        : savedMod || {};

      if (!modData.title && !savedMod) {
        res.status(404).json({ error: 'Data Modul Ajar tidak ditemukan.' });
        return;
      }

      const mergeData = buildModulMergeData({
        profile: snapshot.profile,
        mod: modData,
      });
      const schoolImages = await resolveDocxImageListMap({
        ownerId: ctx.ownerId,
        email: ctx.email,
        accessToken: ctx.accessToken,
        specs: [
          { key: 'logo_sekolah', fileId: snapshot.profile.logoFileId, maxWidthPx: 110, maxHeightPx: 110 },
          { key: 'kop_surat', fileId: snapshot.profile.letterheadFileId, maxWidthPx: 480, maxHeightPx: 110 },
        ],
      });
      const docxBuffer = await renderTemplateWithData('modul', mergeData, schoolImages);
      const fileName = buildExportFileName(
        'modul_ajar',
        modData.title || modData.weekLabel || 'paud',
        'docx'
      );
      const mimeType =
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

      if (archiveToTelegram) {
        const stored = await storeFileToCloudOrLocal({
          buffer: docxBuffer,
          fileName,
          mimeType,
          caption: `Arsip Modul Ajar: ${modData.title || 'PAUD'} (${modData.weekLabel || '-'})`,
          category: 'ekspor_modul',
        });
        const record = await insertMediaFile(
          ctx.ownerId,
          ctx.email,
          {
            studentId: null,
            moduleId: savedMod?.id || moduleId || null,
            assessmentId: null,
            category: 'ekspor_modul',
            fileName,
            mimeType,
            fileSize: docxBuffer.length,
            storageProvider: stored.storageProvider,
            telegramFileId: stored.telegramFileId,
            telegramMessageId: stored.telegramMessageId,
            telegramChannelId: stored.telegramChannelId,
            telegramChannelLabel: stored.telegramChannelLabel,
            localPath: stored.localPath,
            caption: `Arsip Modul Ajar: ${modData.title || 'PAUD'} (${modData.weekLabel || '-'})`,
          },
          ctx.accessToken
        );
        res.json({ file: record });
        return;
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
      res.send(docxBuffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengekspor Modul Ajar DOCX.',
      });
    }
  });

  app.post('/api/export/biodata', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { studentId, archiveToTelegram } = req.body as {
        studentId?: string;
        archiveToTelegram?: boolean;
      };
      if (!studentId) {
        res.status(400).json({ error: 'ID anak didik wajib disertakan.' });
        return;
      }

      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      const studentIndex = snapshot.students.findIndex((s) => s.id === studentId);
      if (studentIndex === -1) {
        res.status(404).json({ error: 'Data anak didik tidak ditemukan.' });
        return;
      }
      const student = snapshot.students[studentIndex];

      const mergeData = buildBiodataMergeData({
        profile: snapshot.profile,
        student,
        attendance: snapshot.attendance,
        assessments: snapshot.assessments,
        reports: snapshot.reports,
        indexNumber: studentIndex,
      });

      const imageMap = await resolveDocxImageListMap({
        ownerId: ctx.ownerId,
        email: ctx.email,
        accessToken: ctx.accessToken,
        specs: [
          { key: 'logo_sekolah', fileId: snapshot.profile.logoFileId, maxWidthPx: 110, maxHeightPx: 110 },
          { key: 'kop_surat', fileId: snapshot.profile.letterheadFileId, maxWidthPx: 480, maxHeightPx: 110 },
          { key: 'foto_anak', fileId: student.photoFileId, maxWidthPx: 140, maxHeightPx: 170 },
        ],
      });

      const docxBuffer = await renderTemplateWithData('biodata', mergeData, imageMap);
      const fileName = buildExportFileName('biodata', student.fullName, 'docx');
      const mimeType =
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

      if (archiveToTelegram) {
        const stored = await storeFileToCloudOrLocal({
          buffer: docxBuffer,
          fileName,
          mimeType,
          caption: `Biodata Anak Didik — ${student.fullName}`,
          category: 'dokumen_pembelajaran',
        });
        const record = await insertMediaFile(
          ctx.ownerId,
          ctx.email,
          {
            studentId: student.id,
            moduleId: null,
            assessmentId: null,
            category: 'dokumen_pembelajaran',
            fileName,
            mimeType,
            fileSize: docxBuffer.length,
            storageProvider: stored.storageProvider,
            telegramFileId: stored.telegramFileId,
            telegramMessageId: stored.telegramMessageId,
            telegramChannelId: stored.telegramChannelId,
            telegramChannelLabel: stored.telegramChannelLabel,
            localPath: stored.localPath,
            caption: `Biodata Anak Didik — ${student.fullName}`,
          },
          ctx.accessToken
        );
        res.json({ file: record });
        return;
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
      res.send(docxBuffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengekspor biodata anak DOCX.',
      });
    }
  });

  const handleBiodataBulkExport = async (
    req: ContextRequest,
    res: Response,
    selectedStudentIds?: string[]
  ) => {
    try {
      const ctx = req.ownerContext!;
      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      if (snapshot.students.length === 0) {
        res.status(400).json({ error: 'Belum ada data anak didik di kelas ini.' });
        return;
      }

      const cleanSelectedIds = Array.isArray(selectedStudentIds)
        ? Array.from(new Set(selectedStudentIds.map((id) => String(id || '').trim()).filter(Boolean)))
        : [];
      const selectedSet = cleanSelectedIds.length > 0 ? new Set(cleanSelectedIds) : null;
      const targetStudents = selectedSet
        ? snapshot.students.filter((st) => selectedSet.has(st.id))
        : snapshot.students;

      if (targetStudents.length === 0) {
        res.status(400).json({ error: 'Tidak ada peserta didik terpilih yang cocok untuk diekspor.' });
        return;
      }

      const schoolImages = await resolveDocxImageListMap({
        ownerId: ctx.ownerId,
        email: ctx.email,
        accessToken: ctx.accessToken,
        specs: [
          { key: 'logo_sekolah', fileId: snapshot.profile.logoFileId, maxWidthPx: 110, maxHeightPx: 110 },
          { key: 'kop_surat', fileId: snapshot.profile.letterheadFileId, maxWidthPx: 480, maxHeightPx: 110 },
        ],
      });

      const entries: Array<{ fileName: string; buffer: Buffer }> = [];
      for (let i = 0; i < targetStudents.length; i += 1) {
        const student = targetStudents[i];
        const mergeData = buildBiodataMergeData({
          profile: snapshot.profile,
          student,
          attendance: snapshot.attendance,
          assessments: snapshot.assessments,
          reports: snapshot.reports,
          indexNumber: i,
        });
        const studentImages = await resolveDocxImageListMap({
          ownerId: ctx.ownerId,
          email: ctx.email,
          accessToken: ctx.accessToken,
          specs: [
            { key: 'foto_anak', fileId: student.photoFileId, maxWidthPx: 140, maxHeightPx: 170 },
          ],
        });
        const buffer = await renderTemplateWithData('biodata', mergeData, {
          ...schoolImages,
          ...studentImages,
        });
        const num = String(i + 1).padStart(2, '0');
        entries.push({
          fileName: buildExportFileName(`${num}_biodata`, student.fullName, 'docx'),
          buffer,
        });
      }

      const zipBuffer = await createZipArchive(entries);
      const zipName = buildExportFileName(
        selectedSet ? 'biodata_terpilih' : 'biodata_kelas',
        `${snapshot.profile.classGroup}_${snapshot.profile.academicYear}`,
        'zip'
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(zipName)}"`);
      res.send(zipBuffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal membuat arsip ZIP biodata kelas.',
      });
    }
  };

  app.get('/api/export/biodata/bulk', requireOwner, async (req: ContextRequest, res) => {
    await handleBiodataBulkExport(req, res);
  });

  app.post('/api/export/biodata/bulk', requireOwner, async (req: ContextRequest, res) => {
    const { studentIds } = (req.body ?? {}) as { studentIds?: string[] };
    await handleBiodataBulkExport(req, res, studentIds);
  });

  app.post('/api/export/roster-docx', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const { ageGroup, gender, activeOnly, search } = (req.body ?? {}) as {
        ageGroup?: string;
        gender?: 'all' | 'L' | 'P';
        activeOnly?: boolean;
        search?: string;
      };
      const snapshot = await getWorkspaceSnapshot(ctx.ownerId, ctx.email, ctx.accessToken);
      let filtered = [...snapshot.students];
      if (ageGroup && ageGroup !== 'ALL') {
        filtered = filtered.filter((s) => (s.ageGroup || '').trim() === ageGroup.trim());
      }
      if (gender === 'L' || gender === 'P') {
        filtered = filtered.filter((s) => s.gender === gender);
      }
      if (activeOnly) {
        filtered = filtered.filter((s) => s.isActive !== false);
      }
      if (search?.trim()) {
        const q = search.trim().toLowerCase();
        filtered = filtered.filter(
          (s) =>
            s.fullName.toLowerCase().includes(q) ||
            s.nickname.toLowerCase().includes(q) ||
            (s.nipd || '').toLowerCase().includes(q) ||
            (s.nik || '').toLowerCase().includes(q)
        );
      }
      filtered.sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));

      const rombelLabel = ageGroup && ageGroup !== 'ALL' ? ageGroup : 'Semua Rombel';
      const buffer = await buildRosterDocxBuffer({
        profile: snapshot.profile,
        students: filtered,
        rombelLabel,
      });

      const fileName = buildExportFileName(
        'daftar_nama_anak',
        `${rombelLabel}_${snapshot.profile.academicYear}`,
        'docx'
      );
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
      res.send(buffer);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : 'Gagal mengekspor daftar nama anak DOCX.',
      });
    }
  });

  // Files Upload (Multipart file OR JSON exported document -> Telegram MTProto Private Channel / Local Fallback)
  app.post('/api/files/upload', requireOwner, upload.single('file'), async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      let buffer: Buffer;
      let fileName: string;
      let mimeType: string;

      if (req.file) {
        buffer = req.file.buffer;
        fileName = req.file.originalname || `dokumen_${Date.now()}`;
        mimeType = req.file.mimetype || 'application/octet-stream';
      } else if (typeof req.body?.textContent === 'string' && req.body?.fileName) {
        buffer = Buffer.from(req.body.textContent, 'utf-8');
        fileName = String(req.body.fileName);
        mimeType = String(req.body.mimeType || 'text/html; charset=utf-8');
      } else {
        res.status(400).json({ error: 'Berkas atau konten ekspor wajib disertakan.' });
        return;
      }

      const category = (req.body?.category || 'dokumen_pembelajaran') as FileCategory;
      const caption = String(req.body?.caption || fileName);
      const studentId = req.body?.studentId ? String(req.body.studentId) : null;
      const moduleId = req.body?.moduleId ? String(req.body.moduleId) : null;
      const assessmentId = req.body?.assessmentId ? String(req.body.assessmentId) : null;
      const channelId = req.body?.channelId ? String(req.body.channelId) : null;

      const hadChannelsBeforeUpload = getEffectiveTelegramConfig().channels.length > 0;
      const stored = await storeFileToCloudOrLocal({
        buffer,
        fileName,
        mimeType,
        caption,
        category,
        channelId,
      });
      if (!hadChannelsBeforeUpload && getEffectiveTelegramConfig().channels.length > 0) {
        await syncTelegramConfigToCloudIfAuthenticated(req);
      }

      const record = await insertMediaFile(
        ctx.ownerId,
        ctx.email,
        {
          studentId,
          moduleId,
          assessmentId,
          category,
          fileName,
          mimeType,
          fileSize: buffer.length,
          storageProvider: stored.storageProvider,
          telegramFileId: stored.telegramFileId,
          telegramMessageId: stored.telegramMessageId,
          telegramChannelId: stored.telegramChannelId,
          telegramChannelLabel: stored.telegramChannelLabel,
          localPath: stored.localPath,
          caption,
        },
        ctx.accessToken
      );

      res.json(record);
    } catch (error) {
      console.error('File upload error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengunggah berkas dokumentasi.',
      });
    }
  });

  app.get('/api/files/:id/download', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      const record = await getMediaFileById(
        ctx.ownerId,
        ctx.email,
        String(req.params.id),
        ctx.accessToken
      );
      if (!record) {
        res.status(404).json({ error: 'Berkas tidak ditemukan.' });
        return;
      }

      const { buffer, found } = await fetchStoredFileBuffer({
        storageProvider: record.storageProvider,
        telegramFileId: record.telegramFileId,
        telegramMessageId: record.telegramMessageId,
        telegramChannelId: record.telegramChannelId,
        localPath: record.localPath,
      });

      if (!found) {
        res.status(404).json({ error: 'Konten berkas tidak ditemukan di penyimpanan.' });
        return;
      }

      res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
      if (req.query.download === '1') {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${encodeURIComponent(record.fileName)}"`
        );
      }
      res.send(buffer);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal mengambil berkas.',
      });
    }
  });

  app.delete('/api/files/:id', requireOwner, async (req: ContextRequest, res) => {
    try {
      const ctx = req.ownerContext!;
      await deleteMediaFileById(ctx.ownerId, ctx.email, String(req.params.id), ctx.accessToken);
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus catatan berkas.',
      });
    }
  });

  // Multi-AI: Generate Modul Ajar Draft
  app.post('/api/ai/modul-ajar', requireOwner, async (req: ContextRequest, res) => {
    try {
      await restoreAiConfigFromCloudIfNeeded(req.ownerContext);
      const { topic, ageGroup, weekLabel, pedagogyModel, selectedDpl, preferredAiEntryId } =
        req.body as {
          topic?: string;
          ageGroup?: string;
          weekLabel?: string;
          pedagogyModel?: string;
          selectedDpl?: string[];
          preferredAiEntryId?: string;
        };

      if (!topic || !topic.trim()) {
        res.status(400).json({ error: 'Topik pembelajaran wajib diisi untuk Asisten AI.' });
        return;
      }

      const draft = await generateModulAjarDraft({
        topic: topic.trim(),
        ageGroup: ageGroup || '5-6 Tahun',
        weekLabel,
        pedagogyModel,
        selectedDpl,
        preferredAiEntryId:
          typeof preferredAiEntryId === 'string' ? preferredAiEntryId.trim() : undefined,
      });

      res.json(draft);
    } catch (error) {
      console.error('AI Modul Ajar error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Asisten AI belum dapat menyusun draf Modul Ajar saat ini.',
      });
    }
  });

  // Multi-AI: Generate Rapor Narasi Draft
  app.post('/api/ai/narasi-rapor', requireOwner, async (req: ContextRequest, res) => {
    try {
      await restoreAiConfigFromCloudIfNeeded(req.ownerContext);
      const {
        student,
        semester,
        assessments,
        attendanceSummary,
        cpChecklistIds,
        cpChecklistLevels,
        sourceMode,
        preferredAiEntryId,
      } = req.body;
      if (!student) {
        res.status(400).json({ error: 'Data anak didik wajib disertakan.' });
        return;
      }

      const cleanChecklistIds = Array.isArray(cpChecklistIds) ? cpChecklistIds : [];
      const cleanChecklistLevels =
        cpChecklistLevels && typeof cpChecklistLevels === 'object' ? cpChecklistLevels : undefined;
      const cleanSourceMode =
        sourceMode === 'checklist_only' ? 'checklist_only' : 'assessments_and_checklist';
      const checkedCount = cleanChecklistLevels
        ? Object.values(cleanChecklistLevels).filter(Boolean).length
        : 0;
      if (cleanSourceMode === 'checklist_only' && cleanChecklistIds.length === 0 && checkedCount === 0) {
        res.status(400).json({
          error:
            'Tandai minimal satu indikator ceklis BB/MB/BSH/BSB terlebih dahulu sebelum membuat narasi AI dari ceklis.',
        });
        return;
      }

      const draft = await generateRaporNarasiDraft({
        student,
        semester: semester || 'Semester 1 (Ganjil)',
        assessments: Array.isArray(assessments) ? assessments : [],
        attendanceSummary: attendanceSummary || { hadir: 0, izin: 0, sakit: 0, alpha: 0 },
        cpChecklistIds: cleanChecklistIds,
        cpChecklistLevels: cleanChecklistLevels,
        sourceMode: cleanSourceMode,
        preferredAiEntryId:
          typeof preferredAiEntryId === 'string' ? preferredAiEntryId.trim() : undefined,
      });

      res.json(draft);
    } catch (error) {
      console.error('AI Rapor error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Asisten AI belum dapat menyusun draf narasi rapor saat ini.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Buku Kerja Guru PAUD berjalan di http://0.0.0.0:${PORT}`);
    void (async () => {
      try {
        const bootRestore = await restoreLatestCloudConfigsOnBoot();
        if (bootRestore.telegramRestored) {
          console.log('Cadangan sesi Telegram berhasil dipulihkan otomatis dari Supabase saat startup.');
        }
        if (bootRestore.aiRestored) {
          console.log('Cadangan pengaturan AI berhasil dipulihkan otomatis dari Supabase saat startup.');
        }
      } catch (err) {
        console.warn('Pemulihan cadangan cloud saat startup dilewati:', err instanceof Error ? err.message : err);
      }

      if (hasTelegramSession() && getEffectiveTelegramConfig().autoConnectOnBoot) {
        const res = await ensureLiveTelegramConnection().catch(() => ({ ok: false }));
        if (!res.ok) {
          setTimeout(() => {
            if (hasTelegramSession() && getEffectiveTelegramConfig().autoConnectOnBoot) {
              void ensureLiveTelegramConnection().catch(() => {});
            }
          }, 3500);
        }
      }
    })();
  });
}

startServer();
