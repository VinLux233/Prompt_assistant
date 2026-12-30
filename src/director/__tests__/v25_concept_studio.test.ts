import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CONCEPT_RESOLUTION_PRESETS,
  DEFAULT_CONCEPT_ENGINE,
  buildConceptId,
  loadSavedConceptRoot,
  saveConceptRoot,
  loadConceptFavorites,
  toggleConceptFavorite,
  requestGenerateConcept,
  requestListConcepts,
} from '../conceptBridge';

describe('v2.5 Concept Studio bridge helpers', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    });
  });

  it('defaults to z_image_turbo engine and provides 16-multiple resolution presets', () => {
    expect(DEFAULT_CONCEPT_ENGINE).toBe('z_image_turbo');
    expect(CONCEPT_RESOLUTION_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const p of CONCEPT_RESOLUTION_PRESETS) {
      expect(p.width % 16).toBe(0);
      expect(p.height % 16).toBe(0);
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
    }
  });

  it('builds safe concept IDs matching ^[A-Za-z0-9_-]+$', () => {
    const id1 = buildConceptId('z_image_turbo', 0);
    const id2 = buildConceptId('minimax_h3', 1);
    expect(id1).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(id2).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(id1).not.toBe(id2);
  });

  it('persists concept root directory and favorites in localStorage', () => {
    expect(loadSavedConceptRoot()).toBe('');
    saveConceptRoot('X:/Media/Concepts');
    expect(loadSavedConceptRoot()).toBe('X:/Media/Concepts');

    expect(loadConceptFavorites()).toEqual([]);
    const fav1 = toggleConceptFavorite('concept_001');
    expect(fav1).toEqual(['concept_001']);
    const fav2 = toggleConceptFavorite('concept_001');
    expect(fav2).toEqual([]);
  });

  it('posts generate_concept and list_concepts payloads to ComfyUI bridge', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.endsWith('/director_bridge/generate_concept')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            prompt_id: 'cp-99',
            concept_id: body.concept_id,
            engine: body.engine,
            seed: body.seed ?? 42,
            expected_output_rel_path: `01_assets/${body.concept_id}.png`,
          }),
        };
      }
      if (url.endsWith('/director_bridge/list_concepts')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            items: [
              {
                concept_id: 'concept_001',
                rel_path: '01_assets/concept_001.png',
                engine: 'z_image_turbo',
                prompt: 'A quiet lantern alley',
                prompt_zh: '静谧的灯笼小巷',
                width: 1536,
                height: 864,
                seed: 42,
                ref_rel_paths: [],
                created_at: 1700000000,
                size_bytes: 2048,
              },
            ],
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', mockFetch);

    const gen = await requestGenerateConcept({
      conceptRoot: 'X:/Media/Concepts',
      conceptId: 'concept_001',
      engine: 'z_image_turbo',
      prompt: 'A quiet lantern alley',
      promptZh: '静谧的灯笼小巷',
      width: 1536,
      height: 864,
      seed: 42,
    });
    expect(gen.prompt_id).toBe('cp-99');
    expect(gen.expected_output_rel_path).toBe('01_assets/concept_001.png');

    const items = await requestListConcepts('X:/Media/Concepts');
    expect(items).toHaveLength(1);
    expect(items[0].concept_id).toBe('concept_001');
    expect(items[0].engine).toBe('z_image_turbo');
  });
});
