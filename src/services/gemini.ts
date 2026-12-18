// Minimal Gemini REST client (no SDK): the key is the user's own, stored on the
// device only, and sent straight to Google — no intermediate server.

const API = 'https://generativelanguage.googleapis.com/v1beta';

export class GeminiError extends Error {
  constructor(message: string, public code: 'no-key' | 'bad-key' | 'quota' | 'network' | 'blocked' | 'parse' | 'other') {
    super(message);
  }
}

export interface GeminiModel {
  id: string; // e.g. "gemini-flash-latest"
  label: string;
}

function headers(key: string) {
  return { 'Content-Type': 'application/json', 'x-goog-api-key': key };
}

async function handle(res: Response): Promise<any> {
  if (res.ok) return res.json();
  let msg = `Erreur ${res.status}`;
  try {
    const j = await res.json();
    msg = j?.error?.message || msg;
  } catch {}
  if (res.status === 400 && /api key/i.test(msg)) throw new GeminiError('Clé API invalide.', 'bad-key');
  if (res.status === 401 || res.status === 403) throw new GeminiError('Clé API refusée par Google.', 'bad-key');
  if (res.status === 429) throw new GeminiError('Quota Gemini atteint, réessayez dans un moment.', 'quota');
  throw new GeminiError(msg, 'other');
}

/** Lists text models usable with generateContent, best first. Also validates the key. */
export async function listModels(key: string): Promise<GeminiModel[]> {
  if (!key) throw new GeminiError('Aucune clé API.', 'no-key');
  let res: Response;
  try {
    res = await fetch(`${API}/models?pageSize=200`, { headers: headers(key) });
  } catch {
    throw new GeminiError('Pas de connexion internet.', 'network');
  }
  const j = await handle(res);
  const models: GeminiModel[] = (j.models || [])
    .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m: any) => ({ id: String(m.name).replace(/^models\//, ''), label: m.displayName || m.name }))
    .filter((m: GeminiModel) => /^gemini/.test(m.id) && !/(tts|image|audio|live|embedding|vision|learnlm|robotics|computer)/.test(m.id));
  return models.sort((a, b) => rankModel(b.id) - rankModel(a.id));
}

/** Prefers the rolling "flash-latest" alias, then the newest stable flash model. */
export function rankModel(id: string): number {
  if (id === 'gemini-flash-latest') return 10_000;
  const v = parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  let score = v * 100;
  if (/flash/.test(id)) score += 50;
  if (/lite/.test(id)) score -= 30;
  if (/pro/.test(id)) score -= 10; // slower & pricier for short budget tasks
  if (/preview|exp/.test(id)) score -= 25;
  if (/-\d{3}$/.test(id)) score -= 2;
  return score;
}

export function pickDefaultModel(models: GeminiModel[]): string {
  return models[0]?.id || 'gemini-flash-latest';
}

export interface GenerateOptions {
  key: string;
  model: string;
  system: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> }>;
  schema?: object;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export async function generate<T = string>(o: GenerateOptions): Promise<T> {
  if (!o.key) throw new GeminiError('Ajoutez votre clé Gemini dans Réglages › Intelligence artificielle.', 'no-key');
  const body: any = {
    systemInstruction: { parts: [{ text: o.system }] },
    contents: o.contents,
    generationConfig: {
      temperature: o.temperature ?? 0.4,
      maxOutputTokens: o.maxOutputTokens ?? 2048,
      ...(o.schema ? { responseMimeType: 'application/json', responseSchema: o.schema } : {}),
    },
  };
  let res: Response;
  try {
    res = await fetch(`${API}/models/${encodeURIComponent(o.model || 'gemini-flash-latest')}:generateContent`, {
      method: 'POST',
      headers: headers(o.key),
      body: JSON.stringify(body),
      signal: o.signal,
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new GeminiError('Pas de connexion internet.', 'network');
  }
  const j = await handle(res);
  const cand = j.candidates?.[0];
  if (!cand) throw new GeminiError('Réponse bloquée par le filtre de sécurité.', 'blocked');
  const text: string = (cand.content?.parts || []).map((p: any) => p.text || '').join('');
  if (!o.schema) return text as T;
  try {
    return JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()) as T;
  } catch {
    throw new GeminiError('Réponse IA illisible, réessayez.', 'parse');
  }
}
