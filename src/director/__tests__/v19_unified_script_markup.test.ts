import { describe, expect, it } from "vitest";

import { buildScopedManifest } from "../exporter";
import { lintManifest } from "../linter";
import {
  applyParsedScriptToState,
  parseUnifiedScript,
  serializeScenesToUnifiedScript,
} from "../scriptMarkup";
import { createDemoWorkspaceState } from "../state";
import { loadProjectSnapshot, saveProjectSnapshot, type StorageLike } from "../storage";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("Phase B: unified script markup parser & 0-token asset/scene extraction", () => {
  const SAMPLE_SCRIPT = [
    "## SC01 铁穹坠落",
    "@角色[lin_yue|林越] 紧握驾驶杆，透过破损舷窗俯瞰 @场景[iron_plaza|铁匠广场]。",
    "他腰间的 @道具[energy_rod|能量棒] 发出刺眼蓝光。",
    "> 旁白：地底三千米，已经七十年没见过太阳。",
    "",
    "## SC02 广场对峙",
    "@角色[lin_yue|林越] 爬出残骸，@角色[city_lord|城主] 站在 @场景[iron_plaza|铁匠广场] 高台俯视。",
    "@旁白[voice_lead|男主旁白] 低沉响起。",
    "> 台词：把能量棒交出来。",
  ].join("\n");

  it("parseUnifiedScript extracts scenes, deduplicated typed assets, per-scene asset refs and narrations at 0 token", () => {
    const parsed = parseUnifiedScript(SAMPLE_SCRIPT, { unitId: "EP01" });

    expect(parsed.scenes).toHaveLength(2);
    expect(parsed.scenes[0].scene_id).toBe("SC01");
    expect(parsed.scenes[0].title).toBe("铁穹坠落");
    expect(parsed.scenes[0].unit_id).toBe("EP01");
    expect(parsed.scenes[0].asset_ids).toEqual(["lin_yue", "iron_plaza", "energy_rod"]);
    expect(parsed.scenes[0].narrations).toEqual(["地底三千米，已经七十年没见过太阳。"]);

    expect(parsed.scenes[1].scene_id).toBe("SC02");
    expect(parsed.scenes[1].asset_ids).toEqual(["lin_yue", "city_lord", "iron_plaza", "voice_lead"]);
    expect(parsed.scenes[1].narrations).toEqual(["把能量棒交出来。"]);

    // Assets deduplicated across scenes
    expect(parsed.assets.map((a) => `${a.type}:${a.asset_id}`)).toEqual([
      "character:lin_yue",
      "scene:iron_plaza",
      "prop:energy_rod",
      "character:city_lord",
      "voice:voice_lead",
    ]);
    expect(parsed.stats).toEqual({ sceneCount: 2, assetCount: 5, narrationCount: 2 });
  });

  it("deduplicates repeated Chinese-only asset tags like @角色[麻雀|灰褐麻雀] across scenes", () => {
    const script = [
      "## SC01 瓦缝漏光",
      "@角色[麻雀|灰褐麻雀] 追着 @道具[金箔光尘|金箔光尘]。",
      "## SC02 撞破纸墙",
      "@角色[麻雀|灰褐麻雀] 再次冲向 @道具[金箔光尘|金箔光尘]。",
    ].join("\n");
    const parsed = parseUnifiedScript(script);
    expect(parsed.assets).toHaveLength(2);
    expect(parsed.assets[0].name).toBe("灰褐麻雀");
    expect(parsed.assets[0].scene_ids).toEqual(["SC01", "SC02"]);
    expect(parsed.assets[1].name).toBe("金箔光尘");
    expect(parsed.assets[1].scene_ids).toEqual(["SC01", "SC02"]);
  });

  it("applyParsedScriptToState preserves locked scenes and existing edited assets while adding new ones", () => {
    const state = createDemoWorkspaceState();
    state.scenes = [
      {
        scene_id: "SC01",
        title: "已锁定旧场次",
        script: "锁定内容绝不可被覆盖",
        locked: true,
        needs_update: false,
      },
    ];
    state.assets = [
      {
        asset_id: "lin_yue",
        name: "林越（手工精修版）",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Custom hand-crafted prompt",
        output_rel_path: "01_assets/lin_yue.png",
        candidate_prefix: "01_assets/_candidates/lin_yue",
      },
    ];

    const parsed = parseUnifiedScript(SAMPLE_SCRIPT);
    const summary = applyParsedScriptToState(state, parsed);

    expect(summary.preservedLockedScenes).toBe(1);
    expect(state.scenes.find((s) => s.scene_id === "SC01")?.script).toBe("锁定内容绝不可被覆盖");
    expect(state.scenes.find((s) => s.scene_id === "SC02")?.title).toBe("广场对峙");

    // Existing lin_yue preserved, 4 new assets added with valid v1.1 relative paths
    expect(state.assets.find((a) => a.asset_id === "lin_yue")?.prompt).toBe("Custom hand-crafted prompt");
    expect(state.assets.find((a) => a.asset_id === "iron_plaza")?.output_rel_path).toBe(
      "01_assets/iron_plaza.png",
    );
    expect(state.assets.find((a) => a.asset_id === "voice_lead")?.output_rel_path).toBe(
      "01_assets/voice_lead.wav",
    );
    expect(summary.addedAssets).toBe(4);
  });

  it("serializeScenesToUnifiedScript round-trips scenes and storage persists unified_script without leaking to v1.1 manifest", () => {
    const storage = createMemoryStorage();
    const state = createDemoWorkspaceState();
    state.unified_script = serializeScenesToUnifiedScript(state.scenes);
    expect(state.unified_script).toContain("## SC01");
    expect(state.unified_script).toContain("## SC02");

    saveProjectSnapshot(state, storage);
    const loaded = loadProjectSnapshot(state.project_id, storage);
    expect(loaded?.unified_script).toBe(state.unified_script);

    const manifest = buildScopedManifest(loaded!, "all");
    expect((manifest as unknown as Record<string, unknown>).unified_script).toBeUndefined();
    const lint = lintManifest(manifest);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });
});
