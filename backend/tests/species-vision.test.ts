import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createD1AuthRepository } from '../src/db/authRepo';
import { createD1Repository } from '../src/db/repository';
import { signJwt } from '../src/middleware/auth';
import { type FullBackendEnv, handleApiRoutes } from '../src/routes/api';
import { type FetchLike } from '../src/routes/auth';
import {
  identifyMarineSpecies,
  parseSpeciesResponseJson,
} from '../src/services/speciesVision';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = [
  '0001_init.sql',
  '0002_catalogs_and_paliers.sql',
  '0003_ffessm_fields.sql',
  '0004_dive_types.sql',
  '0005_comfort_and_mood.sql',
  '0006_certifications_location_and_pdf.sql',
  '0007_diver_profile.sql',
  '0008_ffessm_sync.sql',
  '0009_multi_user.sql',
  '0010_photos_and_species.sql',
]
  .map((f) => readFileSync(resolve(here, `../migrations/${f}`), 'utf8'))
  .join('\n');

const TEST_ENV: FullBackendEnv = {
  APP_JWT_SECRET: 'dummy_jwt_secret_for_species_tests',
  APP_USER_EMAIL: 'diver@example.com',
  GOOGLE_CLIENT_ID: 'dummy-client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'dummy_google_secret',
  APP_ORIGIN: 'https://diving.example.com',
  SUUNTO_CLIENT_ID: 'dummy-suunto-id',
  SUUNTO_CLIENT_SECRET: 'dummy-suunto-secret',
  SUUNTO_SUBSCRIPTION_KEY: 'dummy-sub-key',
  GEMINI_API_KEY: 'dummy_gemini_test_key',
};

function createTestD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(migrationSql);

  function makeStmt(sql: string, bound: SQLInputValue[] = []) {
    return {
      bind(...values: unknown[]) {
        return makeStmt(sql, values as SQLInputValue[]);
      },
      async all<T = Record<string, unknown>>() {
        const results = sqlite.prepare(sql).all(...bound) as T[];
        return { results, success: true, meta: {} };
      },
      async first<T = Record<string, unknown>>() {
        const row = sqlite.prepare(sql).get(...bound) as T | undefined;
        return row ?? null;
      },
      async run() {
        const res = sqlite.prepare(sql).run(...bound);
        return { success: true, meta: { changes: Number(res.changes) } };
      },
    };
  }

  return {
    prepare(sql: string) {
      return makeStmt(sql);
    },
    async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  } as unknown as D1Database;
}

describe('Gemini Vision marine species parser & client', () => {
  it('parses structured JSON, deduplicates scientific names, and normalizes unknown categories', () => {
    const parsed = parseSpeciesResponseJson(`\`\`\`json
    {
      "species": [
        {
          "scientific_name": "Octopus vulgaris",
          "common_name_fr": "Poulpe commun",
          "common_name_es": "Pulpo común",
          "category": "mollusk",
          "confidence": "high"
        },
        {
          "scientific_name": "octopus vulgaris",
          "common_name_fr": "Poulpe",
          "common_name_es": "Pulpo",
          "category": "mollusk",
          "confidence": "medium"
        },
        {
          "scientific_name": "Posidonia oceanica",
          "common_name_fr": "Posidonie",
          "common_name_es": "Posidonia",
          "category": "seagrass_unknown",
          "confidence": "high"
        }
      ]
    }
    \`\`\``);

    expect(parsed).toEqual([
      {
        scientific_name: 'Octopus vulgaris',
        common_name_fr: 'Poulpe commun',
        common_name_es: 'Pulpo común',
        category: 'mollusk',
        confidence: 'high',
      },
      {
        scientific_name: 'Posidonia oceanica',
        common_name_fr: 'Posidonie',
        common_name_es: 'Posidonia',
        category: 'other',
        confidence: 'high',
      },
    ]);
  });

  it('calls Gemini API with x-goog-api-key header and dive context', async () => {
    let capturedUrl = '';
    let capturedApiKeyHeader = '';
    let capturedBodyText = '';

    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      const headers = init?.headers as Record<string, string>;
      capturedApiKeyHeader = headers?.['x-goog-api-key'] ?? '';
      capturedBodyText = String(init?.body ?? '');
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    species: [
                      {
                        scientific_name: 'Epinephelus marginatus',
                        common_name_fr: 'Mérou brun',
                        common_name_es: 'Mero',
                        category: 'fish',
                        confidence: 'high',
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      });
    };

    const res = await identifyMarineSpecies({
      imageBytes: new Uint8Array([1, 2, 3]),
      mimeType: 'image/webp',
      context: { siteName: 'Gabinière', country: 'France', maxDepthM: 25 },
      env: TEST_ENV,
      fetcher: mockFetch,
    });

    expect(capturedUrl).toContain('gemini-3.5-flash-lite:generateContent');
    expect(capturedUrl).not.toContain('dummy_gemini_test_key');
    expect(capturedApiKeyHeader).toBe('dummy_gemini_test_key');
    expect(capturedBodyText).toContain('Gabinière');
    expect(capturedBodyText).toContain('25 m');
    expect(res).toHaveLength(1);
    expect(res[0].scientific_name).toBe('Epinephelus marginatus');
  });
});

describe('Species sightings & catalog REST API with multi-user isolation', () => {
  it('auto-analyzes uploaded photos, supports confirm/edit/delete, computes species stats, and isolates users', async () => {
    const db = createTestD1();
    const authRepo = createD1AuthRepository(db);
    const ownerRepo = createD1Repository(db, 'owner');
    const repoForUser = (uid: string) => createD1Repository(db, uid);

    const r2Store = new Map<string, Uint8Array>();
    const bucket = {
      async put(key: string, val: Uint8Array | ArrayBuffer) {
        r2Store.set(key, val instanceof Uint8Array ? val : new Uint8Array(val));
      },
      async get(key: string) {
        const data = r2Store.get(key);
        if (!data) return null;
        return {
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(data);
              controller.close();
            },
          }),
          async arrayBuffer() {
            return data.slice().buffer;
          },
        };
      },
      async delete(key: string) {
        r2Store.delete(key);
      },
    };

    const mockGeminiFetch: FetchLike = async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    species: [
                      {
                        scientific_name: 'Octopus vulgaris',
                        common_name_fr: 'Poulpe commun',
                        common_name_es: 'Pulpo común',
                        category: 'mollusk',
                        confidence: 'high',
                      },
                      {
                        scientific_name: 'Coris julis',
                        common_name_fr: 'Girelle commune',
                        common_name_es: 'Julia',
                        category: 'fish',
                        confidence: 'medium',
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      });

    const ownerToken = await signJwt(
      { sub: 'owner', userId: 'owner', email: TEST_ENV.APP_USER_EMAIL, role: 'admin', purpose: 'session' },
      TEST_ENV.APP_JWT_SECRET,
    );
    const ownerHeaders = { Authorization: `Bearer ${ownerToken}` };

    const userB = await authRepo.createUser({ email: 'friend@example.com' });
    const userBToken = await signJwt(
      { sub: userB.id, userId: userB.id, email: userB.email, role: 'user', purpose: 'session' },
      TEST_ENV.APP_JWT_SECRET,
    );
    const userBHeaders = { Authorization: `Bearer ${userBToken}` };

    // 1. Owner creates a dive at Port-Cros
    const diveRes = await handleApiRoutes({
      request: new Request('https://diving.example.com/api/dives', {
        method: 'POST',
        headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          started_at: '2026-09-05T10:30:00Z',
          duration_s: 2700,
          max_depth_m: 22,
          avg_depth_m: 14,
          site_name: 'La Gabinière',
          site_country: 'France',
          site_latitude: 42.987,
          site_longitude: 6.392,
        }),
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
      fetcher: mockGeminiFetch,
    });
    expect(diveRes?.status).toBe(201);
    const diveId = ((await diveRes!.json()) as { dive: { id: string } }).dive.id;

    // 2. Owner uploads photo -> automatically analyzed by Gemini Vision
    const form = new FormData();
    form.append('file', new File([new Uint8Array([10, 20, 30])], 'dive.webp', { type: 'image/webp' }));
    const upRes = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/dives/${diveId}/photos`, {
        method: 'POST',
        headers: ownerHeaders,
        body: form,
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
      fetcher: mockGeminiFetch,
    });
    expect(upRes?.status).toBe(201);
    const upBody = (await upRes!.json()) as {
      photo: {
        id: string;
        ai_status: string;
        sightings: Array<{ id: string; species_id: string; scientific_name: string; confirmed_by_user: number }>;
      };
    };
    expect(upBody.photo.ai_status).toBe('done');
    expect(upBody.photo.sightings).toHaveLength(2);
    const octopusSighting = upBody.photo.sightings.find((s) => s.scientific_name === 'Octopus vulgaris')!;
    const wrasseSighting = upBody.photo.sightings.find((s) => s.scientific_name === 'Coris julis')!;

    // 3. Owner confirms Octopus sighting and deletes false-positive Wrasse sighting
    const confirmRes = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/sightings/${octopusSighting.id}`, {
        method: 'PATCH',
        headers: { ...ownerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed_by_user: true, notes: 'Hiding under rock' }),
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(confirmRes?.status).toBe(200);
    expect(((await confirmRes!.json()) as { sighting: { confirmed_by_user: number } }).sighting.confirmed_by_user).toBe(1);

    const delSightingRes = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/sightings/${wrasseSighting.id}`, {
        method: 'DELETE',
        headers: ownerHeaders,
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(delSightingRes?.status).toBe(200);

    // 4. Owner fetches GET /api/species and GET /api/species/:id
    const speciesListRes = await handleApiRoutes({
      request: new Request('https://diving.example.com/api/species', { headers: ownerHeaders }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(speciesListRes?.status).toBe(200);
    const speciesList = ((await speciesListRes!.json()) as {
      species: Array<{ id: string; scientific_name: string; dive_count: number; sites: string[] }>;
    }).species;
    expect(speciesList).toHaveLength(1);
    expect(speciesList[0].scientific_name).toBe('Octopus vulgaris');
    expect(speciesList[0].dive_count).toBe(1);
    expect(speciesList[0].sites).toEqual(['La Gabinière']);

    const speciesDetailRes = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/species/${speciesList[0].id}`, {
        headers: ownerHeaders,
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(speciesDetailRes?.status).toBe(200);
    const detail = ((await speciesDetailRes!.json()) as {
      species: {
        dives: Array<{ dive_id: string }>;
        photos: Array<{ photo_id: string }>;
        site_stats: Array<{ name: string; dive_count: number }>;
      };
    }).species;
    expect(detail.dives[0].dive_id).toBe(diveId);
    expect(detail.photos[0].photo_id).toBe(upBody.photo.id);
    expect(detail.site_stats[0]).toMatchObject({ name: 'La Gabinière', dive_count: 1 });

    // 5. Strict multi-user isolation: User B sees 0 species and gets 404 on Owner's species/sighting/analyze
    const bSpecies = await handleApiRoutes({
      request: new Request('https://diving.example.com/api/species', { headers: userBHeaders }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(((await bSpecies!.json()) as { species: unknown[] }).species).toHaveLength(0);

    const bDetail = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/species/${speciesList[0].id}`, {
        headers: userBHeaders,
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(bDetail?.status).toBe(404);

    const bAnalyze = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/photos/${upBody.photo.id}/analyze`, {
        method: 'POST',
        headers: userBHeaders,
      }),
      env: TEST_ENV,
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
      fetcher: mockGeminiFetch,
    });
    expect(bAnalyze?.status).toBe(404);

    // 6. Missing GEMINI_API_KEY returns controlled 503 on manual analyze
    const noKeyRes = await handleApiRoutes({
      request: new Request(`https://diving.example.com/api/photos/${upBody.photo.id}/analyze`, {
        method: 'POST',
        headers: ownerHeaders,
      }),
      env: { ...TEST_ENV, GEMINI_API_KEY: undefined },
      repo: ownerRepo,
      authRepo,
      repoForUser,
      bucket,
    });
    expect(noKeyRes?.status).toBe(503);
  });
});
