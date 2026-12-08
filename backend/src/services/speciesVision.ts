import { type SightingConfidence, type SpeciesCategory } from '../db/repository';
import { type FetchLike } from '../routes/auth';

export interface GeminiEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface DetectedSpeciesItem {
  scientific_name: string;
  common_name_fr: string;
  common_name_es: string;
  category: SpeciesCategory;
  confidence: SightingConfidence;
}

export interface DiveVisionContext {
  siteName?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  maxDepthM?: number | null;
  avgDepthM?: number | null;
}

const VALID_CATEGORIES = new Set<SpeciesCategory>([
  'fish',
  'mollusk',
  'crustacean',
  'cnidarian',
  'echinoderm',
  'reptile',
  'mammal',
  'flora',
  'other',
]);

const VALID_CONFIDENCES = new Set<SightingConfidence>(['high', 'medium', 'low']);

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function normalizeCategory(raw: unknown): SpeciesCategory {
  if (typeof raw !== 'string') return 'other';
  const cleaned = raw.trim().toLowerCase() as SpeciesCategory;
  return VALID_CATEGORIES.has(cleaned) ? cleaned : 'other';
}

export function normalizeConfidence(raw: unknown): SightingConfidence {
  if (typeof raw !== 'string') return 'medium';
  const cleaned = raw.trim().toLowerCase() as SightingConfidence;
  return VALID_CONFIDENCES.has(cleaned) ? cleaned : 'medium';
}

function buildMarinePrompt(context?: DiveVisionContext): string {
  const hints: string[] = [];
  if (context?.siteName) hints.push(`Dive site: ${context.siteName}`);
  if (context?.country) hints.push(`Country/Region: ${context.country}`);
  if (context?.latitude != null && context?.longitude != null) {
    hints.push(`Approx GPS: ${context.latitude.toFixed(3)}, ${context.longitude.toFixed(3)}`);
  }
  if (context?.maxDepthM != null) hints.push(`Max depth: ${context.maxDepthM} m`);
  if (context?.avgDepthM != null) hints.push(`Avg depth: ${context.avgDepthM} m`);

  const contextBlock = hints.length > 0 ? `\nDive context:\n- ${hints.join('\n- ')}\n` : '';

  return [
    'You are an expert marine biologist specializing in scuba diving fauna and flora identification (especially Mediterranean, Atlantic, and tropical marine species).',
    'Analyze this underwater photograph and identify every clearly visible marine animal or plant/algae species.',
    contextBlock,
    'Rules:',
    '1. Only include real, clearly visible marine species. If the photo only shows divers, boats, equipment, or empty blue water with no identifiable species, return {"species": []}.',
    '2. Use the accepted Latin binomial scientific name (e.g. "Octopus vulgaris", "Epinephelus marginatus", "Posidonia oceanica"). If only genus is certain, use "Genus sp.".',
    '3. Provide accurate common names in French (common_name_fr) and Spanish (common_name_es).',
    '4. Choose category strictly from: fish, mollusk, crustacean, cnidarian, echinoderm, reptile, mammal, flora, other.',
    '5. Choose confidence strictly from: high, medium, low.',
    '6. Deduplicate identical species within the same photo.',
  ].join('\n');
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    species: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          scientific_name: { type: 'STRING' },
          common_name_fr: { type: 'STRING' },
          common_name_es: { type: 'STRING' },
          category: {
            type: 'STRING',
            enum: [
              'fish',
              'mollusk',
              'crustacean',
              'cnidarian',
              'echinoderm',
              'reptile',
              'mammal',
              'flora',
              'other',
            ],
          },
          confidence: {
            type: 'STRING',
            enum: ['high', 'medium', 'low'],
          },
        },
        required: [
          'scientific_name',
          'common_name_fr',
          'common_name_es',
          'category',
          'confidence',
        ],
      },
    },
  },
  required: ['species'],
};

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: { message?: string };
}

export function parseSpeciesResponseJson(rawText: string): DetectedSpeciesItem[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const parsed = JSON.parse(cleaned) as { species?: unknown[] } | unknown[];
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray(parsed.species)
      ? parsed.species
      : [];

  const seen = new Set<string>();
  const out: DetectedSpeciesItem[] = [];

  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const sci = typeof obj.scientific_name === 'string' ? obj.scientific_name.trim() : '';
    if (!sci || sci.length < 2) continue;
    const key = sci.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const fr = typeof obj.common_name_fr === 'string' ? obj.common_name_fr.trim() : '';
    const es = typeof obj.common_name_es === 'string' ? obj.common_name_es.trim() : '';
    out.push({
      scientific_name: sci,
      common_name_fr: fr || sci,
      common_name_es: es || fr || sci,
      category: normalizeCategory(obj.category),
      confidence: normalizeConfidence(obj.confidence),
    });
  }

  return out;
}

export async function identifyMarineSpecies(params: {
  imageBytes: Uint8Array;
  mimeType: string;
  context?: DiveVisionContext;
  env: GeminiEnv;
  fetcher?: FetchLike;
}): Promise<DetectedSpeciesItem[]> {
  const { imageBytes, mimeType, context, env, fetcher = fetch } = params;
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  const model = env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body = {
    contents: [
      {
        parts: [
          { text: buildMarinePrompt(context) },
          {
            inline_data: {
              mime_type: mimeType || 'image/webp',
              data: bytesToBase64(imageBytes),
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const res = await fetcher(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => null)) as GeminiApiResponse | null;
    const detail = errJson?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gemini Vision error: ${detail}`);
  }

  const data = (await res.json()) as GeminiApiResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    return [];
  }
  return parseSpeciesResponseJson(text);
}
