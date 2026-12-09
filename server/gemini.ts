import { GoogleGenAI, Type, type Schema } from '@google/genai';
import {
  normalizeDailyPlans,
  type AiProviderType,
  type AiTestResult,
  type AssessmentEntry,
  type ChecklistDevelopmentLevel,
  type DailyLessonPlan,
  type Student,
} from '../src/types/paud.ts';
import { formatCheckedIndicatorsForAi } from '../src/data/cpPaud2025Checklist.ts';
import { getEffectiveAiConfig, validateHttpsEndpointUrl } from './config.ts';

interface ResolvedAiCandidate {
  label: string;
  provider: AiProviderType;
  model: string;
  apiKey: string;
  baseUrl?: string;
  isServerFallback?: boolean;
}

export interface AiExecutionMeta {
  label: string;
  provider: AiProviderType;
  model: string;
  failoverUsed: boolean;
  attempts: number;
}

const DEFAULT_BASE_URL_BY_PROVIDER: Record<'groq' | 'openai', string> = {
  groq: 'https://api.groq.com/openai/v1',
  openai: 'https://api.openai.com/v1',
};

function sanitizeGeminiModel(rawModel?: string): string {
  const clean = (rawModel || '').trim();
  if (
    !clean ||
    clean.startsWith('gemini-1.5') ||
    clean.startsWith('gemini-2.0') ||
    clean === 'gemini-pro'
  ) {
    return 'gemini-4-hydrogen';
  }
  return clean;
}

function getCandidateEndpoint(candidate: ResolvedAiCandidate): string {
  if (candidate.provider === 'groq') {
    return `${DEFAULT_BASE_URL_BY_PROVIDER.groq}/chat/completions`;
  }
  if (candidate.provider === 'openai') {
    return `${DEFAULT_BASE_URL_BY_PROVIDER.openai}/chat/completions`;
  }
  const rawBase = (candidate.baseUrl || '').trim();
  const check = validateHttpsEndpointUrl(rawBase);
  if (!check.valid || !check.normalized) {
    throw new Error(check.error || 'URL endpoint OpenAI-kompatibel belum diisi dengan benar.');
  }
  return check.normalized.endsWith('/chat/completions')
    ? check.normalized
    : `${check.normalized}/chat/completions`;
}

function buildCandidateQueue(preferredAiEntryId?: string): ResolvedAiCandidate[] {
  const cfg = getEffectiveAiConfig();
  const serverGeminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const queue: ResolvedAiCandidate[] = [];
  const seenSig = new Set<string>();

  const toCandidate = (entry: (typeof cfg.entries)[number]): ResolvedAiCandidate | null => {
    const key = entry.apiKey?.trim() || (entry.provider === 'gemini' ? serverGeminiKey : '');
    if (!key) return null;

    if (entry.provider === 'gemini') {
      return {
        label: entry.label,
        provider: 'gemini',
        model: sanitizeGeminiModel(entry.model),
        apiKey: key,
      };
    }
    if (entry.provider === 'openai_compatible') {
      if (!entry.baseUrl?.trim()) return null;
      return {
        label: entry.label,
        provider: 'openai_compatible',
        model: entry.model.trim() || 'gpt-4o-mini',
        apiKey: key,
        baseUrl: entry.baseUrl.trim(),
      };
    }
    return {
      label: entry.label,
      provider: entry.provider,
      model:
        entry.model.trim() ||
        (entry.provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini'),
      apiKey: key,
    };
  };

  const pushUnique = (item: ResolvedAiCandidate | null) => {
    if (!item) return;
    const sig = `${item.provider}|${item.baseUrl || ''}|${item.model}|${item.apiKey}`;
    if (seenSig.has(sig)) return;
    seenSig.add(sig);
    queue.push(item);
  };

  const enabledEntries = cfg.entries.filter((e) => e.enabled);

  // If user explicitly picked a specific configured key/entry in the AI Picker pop-up,
  // place it first in the queue (and if primary_only mode, use only that choice).
  if (preferredAiEntryId && preferredAiEntryId !== 'auto') {
    if (preferredAiEntryId === '__server_gemini_standard__' && serverGeminiKey) {
      pushUnique({
        label: 'Gemini Server (Standar)',
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        apiKey: serverGeminiKey,
        isServerFallback: true,
      });
    } else if (preferredAiEntryId === '__server_gemini_lite__' && serverGeminiKey) {
      pushUnique({
        label: 'Gemini Server (Ringan)',
        provider: 'gemini',
        model: 'gemini-3.1-flash-lite',
        apiKey: serverGeminiKey,
        isServerFallback: true,
      });
    } else {
      const picked = cfg.entries.find((e) => e.id === preferredAiEntryId);
      if (picked) {
        pushUnique(toCandidate(picked));
      }
    }
  }

  for (const entry of enabledEntries) {
    pushUnique(toCandidate(entry));
  }

  if (cfg.failoverMode === 'primary_only' && queue.length > 0) {
    return [queue[0]];
  }

  if ((cfg.useServerGeminiFallback || queue.length === 0) && serverGeminiKey) {
    pushUnique({
      label: 'Gemini Server (Standar)',
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      apiKey: serverGeminiKey,
      isServerFallback: true,
    });
    pushUnique({
      label: 'Gemini Server (Ringan)',
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      apiKey: serverGeminiKey,
      isServerFallback: true,
    });
  }

  return queue;
}

export function isGeminiConfigured(): boolean {
  return buildCandidateQueue().length > 0;
}

function createGeminiSdkClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractJsonText(rawText: string): string {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned || '{}';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientOrFailoverWorthyError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toUpperCase();
  return (
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('500') ||
    msg.includes('429') ||
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('HIGH DEMAND') ||
    msg.includes('OVERLOADED') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('RATE_LIMIT') ||
    msg.includes('QUOTA') ||
    msg.includes('TIMEOUT') ||
    msg.includes('ABORTED') ||
    msg.includes('FETCH FAILED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('INVALID_API_KEY')
  );
}

function formatReadableAiError(error: unknown): Error {
  const msg = error instanceof Error ? error.message : String(error);
  const upper = msg.toUpperCase();
  if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND')) {
    return new Error(
      'Seluruh penyedia AI aktif sedang mengalami antrean trafik penuh (503). Silakan tunggu sebentar atau tambahkan kunci cadangan (mis. Groq / Gemini Lite) di Pengaturan Koneksi.'
    );
  }
  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return new Error(
      'Batas kuota permintaan AI sementara tercapai (429). Silakan aktifkan kunci cadangan lain di Pengaturan Koneksi atau coba lagi sebentar lagi.'
    );
  }
  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('INVALID_API_KEY') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('401') ||
    upper.includes('403')
  ) {
    return new Error(
      'Kunci API AI belum valid atau tidak memiliki izin akses model. Periksa kembali di menu Pengaturan Koneksi -> Mesin AI.'
    );
  }
  if (upper.includes('TIMEOUT') || upper.includes('ABORT')) {
    return new Error(
      'Waktu tunggu respons AI habis karena koneksi padat. Silakan coba ulang atau gunakan model ringan.'
    );
  }
  return new Error(
    msg && msg.length < 220
      ? `Asisten AI belum berhasil merespons: ${msg}`
      : 'Asisten AI belum berhasil merespons. Silakan periksa kunci API di Pengaturan Koneksi atau coba beberapa detik lagi.'
  );
}

async function callGeminiJsonCandidate(
  candidate: ResolvedAiCandidate,
  params: {
    systemInstruction: string;
    prompt: string;
    geminiSchema: Schema;
  }
): Promise<Record<string, unknown>> {
  const ai = createGeminiSdkClient(candidate.apiKey);
  const response = await ai.models.generateContent({
    model: candidate.model,
    contents: params.prompt,
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: params.geminiSchema,
    },
  });
  const jsonStr = extractJsonText(response.text ?? '{}');
  return JSON.parse(jsonStr) as Record<string, unknown>;
}

async function callOpenAiCompatibleJsonCandidate(
  candidate: ResolvedAiCandidate,
  params: {
    systemInstruction: string;
    prompt: string;
    jsonFieldHint: string;
  }
): Promise<Record<string, unknown>> {
  const endpoint = getCandidateEndpoint(candidate);

  const sendRequest = async (useResponseFormat: boolean) => {
    const bodyPayload: Record<string, unknown> = {
      model: candidate.model,
      temperature: 0.6,
      messages: [
        {
          role: 'system',
          content: `${params.systemInstruction}\n\nBalas HANYA dengan satu objek JSON valid tanpa teks pembuka/penutup di luar JSON.\nStruktur wajib JSON:\n${params.jsonFieldHint}`,
        },
        {
          role: 'user',
          content: params.prompt,
        },
      ],
    };
    if (useResponseFormat) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${candidate.apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(40_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('Respons AI tidak berisi teks JSON.');
    }
    return JSON.parse(extractJsonText(content)) as Record<string, unknown>;
  };

  try {
    return await sendRequest(true);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('HTTP 400') && msg.toLowerCase().includes('response_format')) {
      return await sendRequest(false);
    }
    throw err;
  }
}

async function runMultiProviderJsonGeneration(params: {
  systemInstruction: string;
  prompt: string;
  geminiSchema: Schema;
  jsonFieldHint: string;
  preferredAiEntryId?: string;
  validateParsed: (obj: Record<string, unknown>) => boolean;
}): Promise<{ data: Record<string, unknown>; aiMeta: AiExecutionMeta }> {
  const queue = buildCandidateQueue(params.preferredAiEntryId);
  if (queue.length === 0) {
    throw new Error(
      'Belum ada kunci API AI yang aktif. Tambahkan API Key (Gemini / Groq / OpenAI) di Pengaturan Koneksi.'
    );
  }

  let lastError: unknown;
  let attempts = 0;

  for (let idx = 0; idx < queue.length; idx += 1) {
    const candidate = queue[idx];
    const maxTriesForCandidate = queue.length === 1 ? 2 : 1;

    for (let t = 0; t < maxTriesForCandidate; t += 1) {
      attempts += 1;
      try {
        const parsed =
          candidate.provider === 'gemini'
            ? await callGeminiJsonCandidate(candidate, {
                systemInstruction: params.systemInstruction,
                prompt: params.prompt,
                geminiSchema: params.geminiSchema,
              })
            : await callOpenAiCompatibleJsonCandidate(candidate, {
                systemInstruction: params.systemInstruction,
                prompt: params.prompt,
                jsonFieldHint: params.jsonFieldHint,
              });

        if (!parsed || typeof parsed !== 'object' || !params.validateParsed(parsed)) {
          throw new Error('Format JSON dari penyedia AI belum lengkap.');
        }

        return {
          data: parsed,
          aiMeta: {
            label: candidate.label,
            provider: candidate.provider,
            model: candidate.model,
            failoverUsed: idx > 0,
            attempts,
          },
        };
      } catch (error) {
        lastError = error;
        console.warn(
          `AI failover attempt #${attempts} (${candidate.label} / ${candidate.provider}:${candidate.model}) gagal:`,
          error instanceof Error ? error.message : String(error)
        );
        if (t < maxTriesForCandidate - 1 && isTransientOrFailoverWorthyError(error)) {
          await sleep(700);
          continue;
        }
        break;
      }
    }
  }

  throw formatReadableAiError(lastError);
}

export async function testAiProviderEntry(input: {
  id?: string;
  label?: string;
  provider: AiProviderType;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}): Promise<AiTestResult> {
  const started = Date.now();
  const cfg = getEffectiveAiConfig();
  const saved = input.id ? cfg.entries.find((e) => e.id === input.id) : undefined;
  const resolvedKey =
    input.apiKey?.trim() ||
    saved?.apiKey?.trim() ||
    (input.provider === 'gemini' ? process.env.GEMINI_API_KEY?.trim() || '' : '');

  const model =
    input.provider === 'gemini'
      ? sanitizeGeminiModel(input.model)
      : input.model?.trim() ||
        (input.provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini');

  if (!resolvedKey) {
    return {
      ok: false,
      provider: input.provider,
      model,
      latencyMs: Date.now() - started,
      message: 'API Key belum diisi untuk entri ini.',
    };
  }

  const candidate: ResolvedAiCandidate = {
    label: input.label?.trim() || 'Uji Koneksi AI',
    provider: input.provider,
    model,
    apiKey: resolvedKey,
    baseUrl: input.baseUrl?.trim() || saved?.baseUrl,
  };

  try {
    if (candidate.provider === 'gemini') {
      const parsed = await callGeminiJsonCandidate(candidate, {
        systemInstruction: 'Balas singkat dalam JSON valid.',
        prompt: 'Kembalikan tepat JSON: {"ok": true}',
        geminiSchema: {
          type: Type.OBJECT,
          properties: { ok: { type: Type.BOOLEAN } },
          required: ['ok'],
        },
      });
      if (parsed.ok === undefined) {
        throw new Error('Respons Gemini tidak memuat status ok.');
      }
    } else {
      await callOpenAiCompatibleJsonCandidate(candidate, {
        systemInstruction: 'Balas singkat dalam JSON valid.',
        prompt: 'Kembalikan tepat JSON: {"ok": true}',
        jsonFieldHint: '{ "ok": true }',
      });
    }

    const latencyMs = Date.now() - started;
    return {
      ok: true,
      provider: candidate.provider,
      model: candidate.model,
      latencyMs,
      message: `Koneksi berhasil (${candidate.model}) · ${latencyMs} ms.`,
    };
  } catch (error) {
    return {
      ok: false,
      provider: candidate.provider,
      model: candidate.model,
      latencyMs: Date.now() - started,
      message: formatReadableAiError(error).message,
    };
  }
}

export async function generateModulAjarDraft(input: {
  topic: string;
  ageGroup: string;
  weekLabel?: string;
  pedagogyModel?: string;
  selectedDpl?: string[];
  preferredAiEntryId?: string;
}) {
  const prompt = [
    `Susun draf Modul Ajar / RPPH PAUD Kurikulum Merdeka (Fase Fondasi) untuk 1 PEKAN PENUH berisi 5 HARI BELAJAR AKTIF: Senin, Selasa, Rabu, Kamis, dan Sabtu (tanpa Jumat).`,
    `Terintegrasi pendekatan Pembelajaran Mendalam (Deep Learning: Berkesadaran/Mindful, Bermakna/Meaningful, Menggembirakan/Joyful; alur Memahami, Mengaplikasi, Merefleksi).`,
    `Topik utama: ${input.topic}`,
    `Kelompok usia: ${input.ageGroup}`,
    input.weekLabel ? `Pekan pelaksanaan: ${input.weekLabel}` : '',
    input.pedagogyModel ? `Model pedagogis pilihan: ${input.pedagogyModel}` : '',
    input.selectedDpl && input.selectedDpl.length > 0
      ? `Fokus Dimensi Profil Lulusan: ${input.selectedDpl.join(', ')}`
      : 'Pilih 2-4 Dimensi Profil Lulusan yang paling relevan dari daftar: Keimanan dan Ketakwaan terhadap Tuhan YME, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi.',
    `Aturan rencana 5 hari (dailyPlans): Wajib tepat 5 item berurutan dengan dayKey & dayLabel: senin (Senin), selasa (Selasa), rabu (Rabu), kamis (Kamis), sabtu (Sabtu).`,
    `Variasikan focusType pada 5 hari tersebut agar tidak monoton dan saling melengkapi topik pekan, pilih dari: 'topik_utama', 'eksperimen_sains', 'motorik', 'kreativitas', 'hafalan_doa', 'pembiasaan'. Misalnya selingi kegiatan topik utama dengan eksperimen sains sederhana, permainan motorik, kreasi karya, serta hari khusus penguatan hafalan & doa atau pembiasaan baik di sekolah dan rumah.`,
    `Gunakan bahasa Indonesia yang hangat, konkret, operasional untuk guru PAUD, dan berpusat pada kegiatan bermain bermakna tanpa pemaksaan calistung mekanis.`,
  ]
    .filter(Boolean)
    .join('\n');

  const geminiSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: 'Judul modul ajar yang menarik dan kontekstual' },
      subtopic: { type: Type.STRING, description: 'Subtopik kegiatan main mingguan' },
      pedagogyModel: {
        type: Type.STRING,
        description: 'Strategi atau model main (mis. Sentra, Proyek, Loose Parts)',
      },
      dplDimensions: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '2 sampai 4 Dimensi Profil Lulusan yang dikuatkan',
      },
      cpElements: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: 'Elemen Capaian Pembelajaran PAUD terkait',
      },
      learningObjectives: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '3 tujuan pembelajaran operasional yang teramati selama sepekan',
      },
      materials: { type: Type.STRING, description: 'Ringkasan alat dan bahan main utama sepekan' },
      sparkQuestions: { type: Type.STRING, description: '2-3 pertanyaan pemantik terbuka utama' },
      openingSteps: {
        type: Type.STRING,
        description: 'Ringkasan alur kegiatan awal berkesadaran (mindful) selama sepekan',
      },
      coreUnderstand: {
        type: Type.STRING,
        description: 'Ringkasan inti tahap Memahami selama sepekan',
      },
      coreApply: {
        type: Type.STRING,
        description: 'Ringkasan inti tahap Mengaplikasi selama sepekan',
      },
      coreReflect: {
        type: Type.STRING,
        description: 'Ringkasan inti tahap Merefleksi selama sepekan',
      },
      closingSteps: { type: Type.STRING, description: 'Ringkasan kegiatan penutup mingguan' },
      assessmentPlan: {
        type: Type.STRING,
        description: 'Rencana asesmen autentik (anekdot, ceklis, hasil karya/foto berseri)',
      },
      dailyPlans: {
        type: Type.ARRAY,
        description: 'Tepat 5 rencana harian berurutan untuk Senin, Selasa, Rabu, Kamis, dan Sabtu',
        items: {
          type: Type.OBJECT,
          properties: {
            dayKey: {
              type: Type.STRING,
              description: 'Salah satu dari: senin, selasa, rabu, kamis, sabtu',
            },
            dayLabel: {
              type: Type.STRING,
              description: 'Salah satu dari: Senin, Selasa, Rabu, Kamis, Sabtu',
            },
            focusType: {
              type: Type.STRING,
              description:
                'Pilih satu: topik_utama, hafalan_doa, motorik, eksperimen_sains, pembiasaan, kreativitas',
            },
            activityTitle: { type: Type.STRING, description: 'Judul aktivitas bermain hari ini' },
            materials: { type: Type.STRING, description: 'Alat dan bahan spesifik hari ini' },
            sparkQuestions: { type: Type.STRING, description: 'Pertanyaan pemantik hari ini' },
            openingSteps: { type: Type.STRING, description: 'Kegiatan pembukaan mindful hari ini' },
            coreUnderstand: { type: Type.STRING, description: 'Inti Memahami hari ini' },
            coreApply: { type: Type.STRING, description: 'Inti Mengaplikasi hari ini' },
            coreReflect: { type: Type.STRING, description: 'Inti Merefleksi hari ini' },
            closingSteps: { type: Type.STRING, description: 'Kegiatan penutup hari ini' },
            homeHabitNote: {
              type: Type.STRING,
              description: 'Catatan pembiasaan baik di sekolah & rumah hari ini',
            },
          },
          required: [
            'dayKey',
            'dayLabel',
            'focusType',
            'activityTitle',
            'materials',
            'sparkQuestions',
            'openingSteps',
            'coreUnderstand',
            'coreApply',
            'coreReflect',
            'closingSteps',
            'homeHabitNote',
          ],
        },
      },
    },
    required: [
      'title',
      'subtopic',
      'pedagogyModel',
      'dplDimensions',
      'cpElements',
      'learningObjectives',
      'materials',
      'sparkQuestions',
      'openingSteps',
      'coreUnderstand',
      'coreApply',
      'coreReflect',
      'closingSteps',
      'assessmentPlan',
      'dailyPlans',
    ],
  };

  const jsonFieldHint = `{
  "title": "string",
  "subtopic": "string",
  "pedagogyModel": "string",
  "dplDimensions": ["string"],
  "cpElements": ["string"],
  "learningObjectives": ["string"],
  "materials": "string",
  "sparkQuestions": "string",
  "openingSteps": "string",
  "coreUnderstand": "string",
  "coreApply": "string",
  "coreReflect": "string",
  "closingSteps": "string",
  "assessmentPlan": "string",
  "dailyPlans": [
    {
      "dayKey": "senin|selasa|rabu|kamis|sabtu",
      "dayLabel": "Senin|Selasa|Rabu|Kamis|Sabtu",
      "focusType": "topik_utama|hafalan_doa|motorik|eksperimen_sains|pembiasaan|kreativitas",
      "activityTitle": "string",
      "materials": "string",
      "sparkQuestions": "string",
      "openingSteps": "string",
      "coreUnderstand": "string",
      "coreApply": "string",
      "coreReflect": "string",
      "closingSteps": "string",
      "homeHabitNote": "string"
    }
  ]
}`;

  const { data: parsed, aiMeta } = await runMultiProviderJsonGeneration({
    systemInstruction:
      'Anda adalah pakar kurikulum PAUD Indonesia yang menyusun Modul Ajar Kurikulum Merdeka mingguan (5 hari: Senin, Selasa, Rabu, Kamis, Sabtu) terintegrasi Pembelajaran Mendalam. Selalu balas dalam JSON valid sesuai skema.',
    prompt,
    geminiSchema,
    jsonFieldHint,
    preferredAiEntryId: input.preferredAiEntryId,
    validateParsed: (obj) =>
      typeof obj.title === 'string' && obj.title.trim().length > 0 && Array.isArray(obj.dailyPlans),
  });

  const normalizedDaily = normalizeDailyPlans(
    Array.isArray(parsed.dailyPlans) ? (parsed.dailyPlans as Partial<DailyLessonPlan>[]) : [],
    {
      title: String(parsed.title ?? ''),
      subtopic: String(parsed.subtopic ?? ''),
      materials: String(parsed.materials ?? ''),
      sparkQuestions: String(parsed.sparkQuestions ?? ''),
      openingSteps: String(parsed.openingSteps ?? ''),
      coreUnderstand: String(parsed.coreUnderstand ?? ''),
      coreApply: String(parsed.coreApply ?? ''),
      coreReflect: String(parsed.coreReflect ?? ''),
      closingSteps: String(parsed.closingSteps ?? ''),
    }
  );

  return {
    ...parsed,
    dailyPlans: normalizedDaily,
    aiMeta,
  };
}

export async function generateRaporNarasiDraft(input: {
  student: Student;
  semester: string;
  assessments: AssessmentEntry[];
  attendanceSummary: { hadir: number; izin: number; sakit: number; alpha: number };
  cpChecklistIds?: string[];
  cpChecklistLevels?: Record<string, ChecklistDevelopmentLevel>;
  sourceMode?: 'assessments_and_checklist' | 'checklist_only';
  preferredAiEntryId?: string;
}) {
  const isChecklistOnly = input.sourceMode === 'checklist_only';

  const checklistReference = formatCheckedIndicatorsForAi(
    input.cpChecklistIds,
    input.cpChecklistLevels
  );
  const checklistSection = checklistReference
    ? `Indikator Ceklis Capaian Perkembangan Resmi (CP PAUD 2025 — BSKAP No. 046/H/KR/2025 & Kokurikuler 8 Dimensi Profil Lulusan + Pembelajaran Mendalam) beserta tingkatan perkembangannya (BB = Belum Berkembang, MB = Mulai Berkembang, BSH = Berkembang Sesuai Harapan, BSB = Berkembang Sangat Baik):\n${checklistReference}`
    : 'Belum ada indikator ceklis CP PAUD 2025 yang dinilai secara khusus; susun narasi yang tetap hangat, realistis untuk usia anak, dan mengajak observasi lanjutan.';

  const evidenceLines = isChecklistOnly
    ? 'Mode penulisan khusus: HANYA berdasarkan daftar indikator Ceklis Capaian Perkembangan (BB/MB/BSH/BSB) di bawah ini.'
    : input.assessments.length > 0
      ? input.assessments
          .map(
            (a, idx) =>
              `${idx + 1}. [${a.instrumentType.toUpperCase()} · ${a.observedDate} · ${a.cpElement}] ${a.title}: ${a.observationNotes}${a.childQuote ? ` Celoteh anak: "${a.childQuote}"` : ''}${a.teacherAnalysis ? ` Analisis: ${a.teacherAnalysis}` : ''}`
          )
          .join('\n')
      : 'Belum ada catatan asesmen spesifik pada semester ini.';

  const modeInstruction = isChecklistOnly
    ? `Aturan penulisan KHUSUS MODE CEKLIS: Susun narasi murni berdasarkan indikator ceklis dan tingkat perkembangan (BB/MB/BSH/BSB) yang tercantum di atas TANPA mengarang peristiwa observasi harian atau cerita spesifik yang tidak ada pada ceklis. Gunakan sapaan "Ananda ${input.student.nickname}", apresiasi kekuatan pada indikator BSH/BSB dengan kalimat yang memberi semangat bagi anak dan orang tua, jelaskan dengan bahasa lembut hal yang sedang dilatih pada indikator MB/BB, dan berikan saran pendampingan menyenangkan serta konkret yang bisa dilakukan orang tua di rumah.`
    : `Aturan penulisan: Gunakan sapaan "Ananda ${input.student.nickname}", bahasa positif, apresiatif, memberi semangat bagi orang tua, dan akurat sesuai tingkat perkembangan (BSB: berkembang sangat baik/konsisten memberi contoh; BSH: berkembang sesuai harapan secara mandiri; MB: mulai berkembang dan berlatih; BB: masih memerlukan bimbingan hangat dan stimulus). Jangan mengarang peristiwa spesifik di luar bukti, hindari label negatif, dan sertakan saran konkret yang menyenangkan dan mudah diterapkan orang tua di rumah.`;

  const prompt = [
    `Susun draf Rapor Narasi Perkembangan Anak PAUD mengacu pada CP PAUD 2025 (Keputusan Kepala BSKAP Kemendikdasmen No. 046/H/KR/2025 & Panduan Kokurikuler 8 Dimensi Profil Lulusan + Pembelajaran Mendalam) berdasarkan data guru berikut:`,
    `Nama Anak: ${input.student.fullName} (Panggilan: ${input.student.nickname}), Usia: ${input.student.ageGroup}, Semester: ${input.semester}.`,
    `Catatan khusus/karakter anak: ${input.student.specialNotes || '-'}`,
    `Rekap kehadiran: Hadir ${input.attendanceSummary.hadir} hari, Izin ${input.attendanceSummary.izin} hari, Sakit ${input.attendanceSummary.sakit} hari, Tanpa Keterangan ${input.attendanceSummary.alpha} hari.`,
    isChecklistOnly ? '' : `Bukti Asesmen Autentik:\n${evidenceLines}`,
    checklistSection,
    modeInstruction,
  ]
    .filter(Boolean)
    .join('\n\n');

  const geminiSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      narrativeAgama: {
        type: Type.STRING,
        description: 'Narasi perkembangan elemen Nilai Agama dan Budi Pekerti (1 paragraf utuh 3-5 kalimat)',
      },
      narrativeJatiDiri: {
        type: Type.STRING,
        description: 'Narasi perkembangan elemen Jati Diri (1 paragraf utuh 3-5 kalimat)',
      },
      narrativeLiterasiSteam: {
        type: Type.STRING,
        description:
          'Narasi perkembangan elemen Dasar-dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni (1 paragraf utuh 3-5 kalimat)',
      },
      narrativeP5: {
        type: Type.STRING,
        description:
          'Narasi keterlibatan dan perkembangan karakter anak pada Kokurikuler / Pembelajaran Mendalam (8 Dimensi Profil Lulusan, 1 paragraf 2-4 kalimat)',
      },
      reflectionParents: {
        type: Type.STRING,
        description:
          'Refleksi positif, kata penyemangat untuk anak & keluarga, serta 2-3 saran kegiatan kolaborasi orang tua di rumah yang praktis (3-5 kalimat)',
      },
    },
    required: [
      'narrativeAgama',
      'narrativeJatiDiri',
      'narrativeLiterasiSteam',
      'narrativeP5',
      'reflectionParents',
    ],
  };

  const jsonFieldHint = `{
  "narrativeAgama": "string",
  "narrativeJatiDiri": "string",
  "narrativeLiterasiSteam": "string",
  "narrativeP5": "string",
  "reflectionParents": "string"
}`;

  const { data: parsed, aiMeta } = await runMultiProviderJsonGeneration({
    systemInstruction:
      'Anda adalah guru PAUD berpengalaman yang menulis laporan perkembangan narasi mengacu CP PAUD 2025 (BSKAP No. 046/H/KR/2025) dan Pembelajaran Mendalam untuk orang tua. Tulis paragraf yang hangat, memotivasi orang tua, jelas, bebas jargon teknis berlebihan, dan selalu dalam JSON valid.',
    prompt,
    geminiSchema,
    jsonFieldHint,
    preferredAiEntryId: input.preferredAiEntryId,
    validateParsed: (obj) =>
      typeof obj.narrativeAgama === 'string' &&
      typeof obj.narrativeJatiDiri === 'string' &&
      typeof obj.narrativeLiterasiSteam === 'string',
  });

  return {
    ...parsed,
    aiMeta,
  };
}
