import { describe, expect, it } from "vitest";

import {
  auditProjectCinematicQuality,
  autoFixFilmAuditIssues,
  restoreFilmAuditUndo,
} from "../filmAudit";
import { lintManifest } from "../linter";
import {
  resetDownstreamFromUnifiedScript,
  restorePipelineValveUndo,
} from "../pipelineValve";
import { createDemoWorkspaceState, toProjectManifest } from "../state";
import { createVisualStyleFromPreset } from "../visualStyle";

describe("v2.2 Script-anchored downstream reset valve (TDD)", () => {
  it("resets clips_only while preserving unified_script, visual_style, and approved assets, and supports undo", () => {
    const state = createDemoWorkspaceState();
    state.visual_style = createVisualStyleFromPreset("paper_cut");
    state.unified_script = [
      "## SC01 瓦缝漏光",
      "@场景[scene_eaves|朱红瓦当屋檐]下，@角色[sparrow_main|灰褐麻雀]盯着@道具[prop_dust|金箔光尘]。",
      "> 旁白：微小的起点。",
    ].join("\n");

    const origAssetCount = state.assets.length;
    const origClipCount = state.clips.length;

    const res = resetDownstreamFromUnifiedScript(state, "clips_only");
    expect(res.mode).toBe("clips_only");
    expect(res.clearedClipCount).toBe(origClipCount);
    expect(state.clips).toEqual([]);
    expect(state.assets.length).toBe(origAssetCount);
    expect(state.visual_style?.preset_id).toBe("paper_cut");
    expect(state.unified_script).toContain("SC01 瓦缝漏光");

    // Undo restores clips and scenes cleanly
    expect(restorePipelineValveUndo(state, res.undoSnapshot)).toBe(true);
    expect(state.clips.length).toBe(origClipCount);
  });

  it("resets assets_and_clips from unified_script cleanly, marks rebuilt assets stale for safe archive, and keeps v1.1 manifest valid", () => {
    const state = createDemoWorkspaceState();
    state.visual_style = createVisualStyleFromPreset("paper_cut");
    state.unified_script = [
      "## SC01 瓦缝漏光",
      "@场景[scene_eaves|朱红瓦当屋檐]下，@角色[sparrow_main|灰褐麻雀]盯着@道具[prop_dust|金箔光尘]。",
      "## SC02 破墙而出",
      "@角色[sparrow_main|灰褐麻雀]穿破纸墙。",
    ].join("\n");

    const res = resetDownstreamFromUnifiedScript(state, "assets_and_clips");
    expect(res.mode).toBe("assets_and_clips");
    expect(res.sceneCount).toBe(2);
    expect(res.assetCount).toBe(3);
    expect(state.clips).toEqual([]);
    expect(state.assets.map((a) => a.asset_id)).toEqual([
      "scene_eaves",
      "sparrow_main",
      "prop_dust",
    ]);
    // All rebuilt visual assets are marked pending & stale (safe archive on HDD, flagged on canvas)
    expect(state.assets.every((a) => a.status === "pending")).toBe(true);
    expect(state.stale_asset_ids).toEqual(["scene_eaves", "sparrow_main", "prop_dust"]);

    // Character & prop must have studio-isolated style, while scene gets full style
    const sparrow = state.assets.find((a) => a.asset_id === "sparrow_main")!;
    const scene = state.assets.find((a) => a.asset_id === "scene_eaves")!;
    expect(sparrow.prompt).toContain("STRICT BACKGROUND OVERRIDE");
    expect(scene.prompt).toContain("[Visual Style:");

    // Exported v1.1 manifest must strip stale_asset_ids and pass lintManifest with 0 errors
    const manifest = toProjectManifest(state) as unknown as Record<string, unknown>;
    expect(manifest.stale_asset_ids).toBeUndefined();
    expect(manifest.stale_clip_ids).toBeUndefined();
    expect(lintManifest(toProjectManifest(state)).valid).toBe(true);
  });

  it("auto-hydrates unified_script from existing scenes[] when unified_script is empty so the valve never wipes a project blank", () => {
    const state = createDemoWorkspaceState();
    state.unified_script = "";
    const origSceneCount = state.scenes.length;

    const res = resetDownstreamFromUnifiedScript(state, "clips_only");
    expect(state.unified_script?.trim().length).toBeGreaterThan(0);
    expect(res.sceneCount).toBe(origSceneCount);
  });
});

describe("v2.2 Real entity-level audit auto-fix for small-subject vs aerial scene proportion (TDD)", () => {
  it("creates a real <scene_id>_closeup asset, swaps clip ref_asset_ids away from aerial scene, marks stale IDs, and strips _detail on aerial shots", () => {
    const state = createDemoWorkspaceState();
    state.visual_style = createVisualStyleFromPreset("paper_cut");
    state.assets = [
      {
        asset_id: "sparrow_main_detail",
        name: "麻雀 · 面部定妆特写",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Close-up portrait of sparrow face.",
        output_rel_path: "01_assets/sparrow_main_detail.png",
      },
      {
        asset_id: "sparrow_main",
        name: "麻雀·主定妆三视图",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "Character turnaround sheet of sparrow.",
        output_rel_path: "01_assets/sparrow_main.png",
      },
      {
        asset_id: "scene_eaves_tile",
        name: "朱红瓦当屋檐",
        type: "scene",
        tier: "hero",
        status: "approved",
        prompt_zh: "9:16竖屏航拍大广角俯瞰，一座恢弘的中式宫殿集群由多层手工纸雕叠合而成。",
        prompt: "Aerial wide establishing vista of monumental Chinese palace rooftops.",
        output_rel_path: "01_assets/scene_eaves_tile.png",
      },
    ];
    state.clips = [
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH010_C01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["sparrow_main", "scene_eaves_tile"],
        previz_rel_path: "03_previz/SH010_C01.mp4",
        final_rel_path: "04_final_shots/SH010_C01.mp4",
        prompt_zh: "缓慢推进特写，灰褐麻雀蹲在朱红瓦当边缘，羽毛细节清晰可见。",
        prompt: "Slow dolly-in close-up, a sparrow perched on a vermilion roof eave, crisp feather details.",
      },
      {
        scene_id: "SC02",
        needs_update: false,
        clip_id: "SH020_C01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 73,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["sparrow_main", "scene_eaves_tile"],
        previz_rel_path: "03_previz/SH020_C01.mp4",
        final_rel_path: "04_final_shots/SH020_C01.mp4",
        prompt_zh: "低角度跟拍，麻雀从瓦当边缘振翅起飞。",
        prompt: "Low-angle tracking shot, sparrow leaping from the roof eave.",
      },
      {
        scene_id: "SC03",
        needs_update: false,
        clip_id: "SH030_C01",
        track: "Ref2VA",
        width: 576,
        height: 1024,
        frames: 141,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        ref_asset_ids: ["sparrow_main_detail", "scene_eaves_tile"],
        previz_rel_path: "03_previz/SH030_C01.mp4",
        final_rel_path: "04_final_shots/SH030_C01.mp4",
        prompt_zh: "航拍大远景俯瞰整座宏伟宫殿集群，一只麻雀掠过屋脊。",
        prompt: "Aerial wide shot gliding over monumental palace rooftops, a sparrow flying across.",
      },
    ];

    const before = auditProjectCinematicQuality(state, "all");
    expect(before.issues.filter((i) => i.code === "SCALE_PROPORTION_RISK").length).toBe(3);

    const fixRes = autoFixFilmAuditIssues(state, "all");
    expect(fixRes.createdAssetIds).toContain("scene_eaves_tile_closeup");
    // Only ONE closeup asset created idempotently for both SH010_C01 and SH020_C01
    expect(state.assets.filter((a) => a.asset_id === "scene_eaves_tile_closeup")).toHaveLength(1);

    const closeupAsset = state.assets.find((a) => a.asset_id === "scene_eaves_tile_closeup")!;
    expect(closeupAsset.type).toBe("scene");
    expect(closeupAsset.status).toBe("pending");
    expect(closeupAsset.prompt).toContain("[Visual Style:");

    // Close-up/medium shots swapped from aerial scene_eaves_tile to scene_eaves_tile_closeup
    expect(state.clips[0].ref_asset_ids).toContain("scene_eaves_tile_closeup");
    expect(state.clips[0].ref_asset_ids).not.toContain("scene_eaves_tile");
    expect(state.clips[1].ref_asset_ids).toContain("scene_eaves_tile_closeup");
    expect(state.clips[1].ref_asset_ids).not.toContain("scene_eaves_tile");

    // Pure aerial shot stripped close-up _detail face card & kept aerial scene
    expect(state.clips[2].ref_asset_ids).not.toContain("sparrow_main_detail");
    expect(state.clips[2].ref_asset_ids).toContain("scene_eaves_tile");

    // Stale tracking populated for Infinite Canvas highlight
    expect(state.stale_asset_ids).toContain("scene_eaves_tile_closeup");
    expect(state.stale_clip_ids).toContain("SH010_C01");
    expect(state.stale_clip_ids).toContain("SH030_C01");

    // Re-audit is clean 100/100 and exported v1.1 manifest is valid
    const after = auditProjectCinematicQuality(state, "all");
    expect(after.issues).toEqual([]);
    expect(after.score).toBe(100);
    expect(lintManifest(toProjectManifest(state)).valid).toBe(true);

    // Undo restores everything including stale arrays and removes derived asset
    expect(restoreFilmAuditUndo(state, fixRes.undoSnapshot)).toBe(true);
    expect(state.assets.some((a) => a.asset_id === "scene_eaves_tile_closeup")).toBe(false);
    expect(state.clips[0].ref_asset_ids).toContain("scene_eaves_tile");
  });
});
