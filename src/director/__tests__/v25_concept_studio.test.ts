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
  requestImportConceptToAsset,
  upsertConceptAssetIntoDirectorProject,
} from '../conceptBridge';
import {
  sendPromptToConceptStudio,
  consumePendingConceptPrompt,
  subscribeConceptPrompt,
  startAssetWorkshopSession,
  getAssetWorkshopSession,
  clearAssetWorkshopSession,
  subscribeAssetWorkshopSession,
} from '../promptBridge';
import { createBlankProject, loadProjectSnapshot, saveProjectSnapshot } from '../storage';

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
      negativePrompt: 'watermark, text',
      negativePromptZh: '水印，文字',
      width: 1536,
      height: 864,
      seed: 42,
    });
    expect(gen.prompt_id).toBe('cp-99');
    expect(gen.expected_output_rel_path).toBe('01_assets/concept_001.png');
    const firstCallBody = JSON.parse(String((mockFetch.mock.calls[0]?.[1] as RequestInit)?.body || '{}'));
    expect(firstCallBody.negative_prompt).toBe('watermark, text');
    expect(firstCallBody.negative_prompt_zh).toBe('水印，文字');

    const items = await requestListConcepts('X:/Media/Concepts');
    expect(items).toHaveLength(1);
    expect(items[0].concept_id).toBe('concept_001');
    expect(items[0].engine).toBe('z_image_turbo');
  });

  it('bridges prompts from CascadeAssistant to ConceptStudio via promptBridge', () => {
    const seen: Array<{ promptZh: string; promptEn: string }> = [];
    const unsub = subscribeConceptPrompt((p) => {
      if (p) seen.push({ promptZh: p.promptZh, promptEn: p.promptEn });
    });

    const sent = sendPromptToConceptStudio({
      promptZh: '白衣尖耳少女坐于青石台',
      promptEn: 'A maiden with pointed ears sitting on a stone platform',
      negativePromptZh: '多余手指，水印',
      negativePromptEn: 'extra fingers, watermark',
      source: '词库助手',
    });
    expect(sent).not.toBeNull();
    expect(seen).toHaveLength(1);
    expect(seen[0].promptZh).toContain('白衣尖耳少女');

    const consumed = consumePendingConceptPrompt();
    expect(consumed?.promptEn).toContain('pointed ears');
    expect(consumed?.negativePromptZh).toBe('多余手指，水印');
    expect(consumed?.negativePromptEn).toBe('extra fingers, watermark');
    expect(consumePendingConceptPrompt()).toBeNull();
    unsub();
  });

  it('imports concept image via bridge and upserts into Director project (create + bind modes)', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.endsWith('/director_bridge/import_concept_to_asset')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            asset_id: body.asset_id,
            approved_rel_path: `01_assets/${body.asset_id}.png`,
            candidate_rel_path: `01_assets/_candidates/${body.asset_id}/${body.asset_id}_0001.png`,
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await requestImportConceptToAsset({
      conceptRoot: 'X:/Media/Concepts',
      conceptRelPath: '01_assets/concept_001.png',
      projectRoot: 'X:/Media/MyFilm',
      assetId: 'char_elf',
    });
    expect(res.approved_rel_path).toBe('01_assets/char_elf.png');

    // Create & save a Director project in localStorage and test both create & bind modes
    const proj = createBlankProject('proj_test', '测试影片');
    saveProjectSnapshot(proj);
    const created = upsertConceptAssetIntoDirectorProject({
      projectId: proj.project_id,
      mode: 'create',
      assetId: 'char_elf',
      name: '白衣尖耳少女',
      type: 'character',
      prompt: 'A maiden with pointed ears',
      promptZh: '白衣尖耳少女',
      approvedRelPath: res.approved_rel_path,
    });
    expect(created.ok).toBe(true);
    let snap = loadProjectSnapshot(proj.project_id);
    expect(snap?.assets.some((a) => a.asset_id === 'char_elf' && a.status === 'approved')).toBe(true);

    // Bind mode replaces existing slot without duplicating
    const bound = upsertConceptAssetIntoDirectorProject({
      projectId: proj.project_id,
      mode: 'bind',
      assetId: 'char_elf',
      name: '白衣尖耳少女（精修版）',
      type: 'character',
      prompt: 'Refined H3 maiden',
      promptZh: '白衣尖耳少女精修版',
      approvedRelPath: '01_assets/char_elf.png',
    });
    expect(bound.ok).toBe(true);
    snap = loadProjectSnapshot(proj.project_id);
    const matching = snap?.assets.filter((a) => a.asset_id === 'char_elf') || [];
    expect(matching).toHaveLength(1);
    expect(matching[0].prompt).toBe('Refined H3 maiden');
  });

  it('tracks AssetWorkshopSession across Director -> Assistant -> Concept -> Canvas flow', () => {
    const events: Array<string | null> = [];
    const unsub = subscribeAssetWorkshopSession((s) => {
      events.push(s ? `${s.projectId}:${s.assetId}` : null);
    });

    const session = startAssetWorkshopSession(
      {
        projectId: 'proj_1229',
        projectTitle: '剪纸世界',
        projectRoot: 'X:/Media/PaperCut',
        assetId: 'character_02',
        assetName: '灰褐麻雀',
        assetType: 'character',
        promptZh: '灰褐手工剪纸麻雀三视图',
        promptEn: 'Paper-cut sparrow turnaround sheet',
      },
      'assistant',
    );
    expect(session.assetId).toBe('character_02');
    expect(getAssetWorkshopSession()?.projectTitle).toBe('剪纸世界');
    expect(events).toEqual(['proj_1229:character_02']);

    // Starting directly to concept also populates pending concept prompt
    startAssetWorkshopSession(
      {
        projectId: 'proj_1229',
        projectTitle: '剪纸世界',
        projectRoot: 'X:/Media/PaperCut',
        assetId: 'scene_01',
        assetName: '朱红瓦当',
        assetType: 'scene',
        promptZh: '朱红剪纸屋檐广角镜头',
        promptEn: 'Crimson paper-cut eaves wide establishing shot',
      },
      'concept',
    );
    const pending = consumePendingConceptPrompt();
    expect(pending?.promptZh).toContain('朱红剪纸屋檐');
    expect(getAssetWorkshopSession()?.assetId).toBe('scene_01');

    clearAssetWorkshopSession();
    expect(getAssetWorkshopSession()).toBeNull();
    unsub();
  });
});
