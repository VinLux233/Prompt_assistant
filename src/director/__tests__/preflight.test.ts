import { describe, expect, it, vi } from "vitest";

import { lintManifest } from "../linter";
import {
  COMMON_RESOLUTION_PRESETS,
  VALID_FRAME_PRESETS,
  addAsset,
  addClip,
  autoBindClipRefAssets,
  clearUnreadyVoiceRefs,
  convertAllClipsToRef2VA,
  getPreflightStats,
  moveClipOrder,
  removeAsset,
  removeClip,
  restorePreflightUndo,
} from "../preflight";
import {
  clearPendingBridgePrompt,
  consumePendingBridgePrompt,
  getPendingBridgePrompt,
  sendPromptToDirector,
  subscribeBridgePrompt,
} from "../promptBridge";
import { createDemoWorkspaceState, toProjectManifest } from "../state";

describe("director preflight, CRUD & promptBridge (TDD)", () => {
  it("adds and removes assets while cleaning dangling clip references", () => {
    const state = createDemoWorkspaceState();
    const added = addAsset(state, { name: "竹制茶盘", type: "prop", tier: "transient" });
    expect(state.assets.some((a) => a.asset_id === added.asset_id)).toBe(true);

    // Attach added asset + voice_narrator to SH020_C01
    const sh020 = state.clips.find((c) => c.clip_id === "SH020_C01")!;
    sh020.ref_asset_ids = [...(sh020.ref_asset_ids || []), added.asset_id];
    sh020.voice_ref_asset_id = "voice_narrator";

    // Removing visual asset cleans ref_asset_ids
    removeAsset(state, added.asset_id);
    expect(state.assets.some((a) => a.asset_id === added.asset_id)).toBe(false);
    expect(sh020.ref_asset_ids).not.toContain(added.asset_id);

    // Removing voice asset cleans voice_ref_asset_id
    removeAsset(state, "voice_narrator");
    expect(sh020.voice_ref_asset_id).toBeNull();
  });

  it("adds, reorders (up/down), and removes clips cleanly", () => {
    const state = createDemoWorkspaceState();
    const newClip = addClip(state, "SC02", { track: "Ref2VA" });
    expect(state.clips.map((c) => c.clip_id)).toEqual(["SH010_C01", "SH020_C01", newClip.clip_id]);

    // Move newly added clip up twice -> becomes first
    expect(moveClipOrder(state, newClip.clip_id, "up")).toBe(true);
    expect(moveClipOrder(state, newClip.clip_id, "up")).toBe(true);
    expect(state.clips[0].clip_id).toBe(newClip.clip_id);
    // Moving further up is a no-op
    expect(moveClipOrder(state, newClip.clip_id, "up")).toBe(false);

    // Move down once -> index 1
    expect(moveClipOrder(state, newClip.clip_id, "down")).toBe(true);
    expect(state.clips[1].clip_id).toBe(newClip.clip_id);

    // Remove clip
    expect(removeClip(state, newClip.clip_id)).toBe(true);
    expect(state.clips.length).toBe(2);
    expect(COMMON_RESOLUTION_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(VALID_FRAME_PRESETS).toEqual([73, 124, 141, 175, 209]);
  });

  it("converts all FL2VA clips to Ref2VA, maps first_frame asset, passes lint, and supports undo", () => {
    const state = createDemoWorkspaceState();
    expect(getPreflightStats(state).fl2vaCount).toBe(1);

    const res = convertAllClipsToRef2VA(state);
    expect(res.convertedCount).toBe(1);
    expect(getPreflightStats(state).fl2vaCount).toBe(0);

    const sh010 = state.clips.find((c) => c.clip_id === "SH010_C01")!;
    expect(sh010.track).toBe("Ref2VA");
    expect(sh010.ref_asset_ids).toContain("prod_tea_can");
    expect(sh010.first_frame_rel_path).toBeNull();

    const lint = lintManifest(toProjectManifest(state));
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);

    // Undo restores original FL2VA track and first_frame_rel_path
    expect(restorePreflightUndo(state, res.undoSnapshot)).toBe(true);
    const restored = state.clips.find((c) => c.clip_id === "SH010_C01")!;
    expect(restored.track).toBe("FL2VA");
    expect(restored.first_frame_rel_path).toBe("01_assets/prod_tea_can.png");
    expect(restored.ref_asset_ids).toEqual([]);
  });

  it("clears all voice_ref_asset_id references and supports undo", () => {
    const state = createDemoWorkspaceState();
    expect(getPreflightStats(state).voiceRefCount).toBe(1);

    const res = clearUnreadyVoiceRefs(state);
    expect(res.clearedCount).toBe(1);
    expect(getPreflightStats(state).voiceRefCount).toBe(0);
    expect(state.clips.every((c) => c.voice_ref_asset_id === null)).toBe(true);

    const lint = lintManifest(toProjectManifest(state));
    expect(lint.valid).toBe(true);

    // Undo restores voice ref
    expect(restorePreflightUndo(state, res.undoSnapshot)).toBe(true);
    expect(getPreflightStats(state).voiceRefCount).toBe(1);
  });

  it("autoBindClipRefAssets binds matching visual assets to Ref2VA clips with empty/stale refs and supports fallback", () => {
    const state = createDemoWorkspaceState();
    state.assets = [
      {
        asset_id: "sparrow_main",
        name: "麻雀·主定妆三视图",
        type: "character",
        tier: "hero",
        status: "approved",
        prompt: "sparrow",
        output_rel_path: "01_assets/sparrow_main.png",
      },
      {
        asset_id: "scene_eaves_tile",
        name: "朱红瓦当屋檐",
        type: "scene",
        tier: "hero",
        status: "approved",
        prompt: "vermilion eaves",
        output_rel_path: "01_assets/scene_eaves_tile.png",
      },
      {
        asset_id: "prop_golden_dust",
        name: "金箔光尘",
        type: "prop",
        tier: "hero",
        status: "approved",
        prompt: "gold dust",
        output_rel_path: "01_assets/prop_golden_dust.png",
      },
    ];
    const clip = state.clips[1];
    clip.track = "Ref2VA";
    clip.ref_asset_ids = [];
    clip.prompt_zh = "9:16竖屏特写，朱红瓦当屋檐下，一只灰褐麻雀盯着金箔光尘。";
    clip.prompt = "Close-up of a sparrow under vermilion eaves watching gold dust.";

    const res = autoBindClipRefAssets(state);
    expect(res.boundCount).toBe(1);
    expect(clip.ref_asset_ids).toContain("sparrow_main");
    expect(clip.ref_asset_ids).toContain("scene_eaves_tile");
    expect(clip.ref_asset_ids).toContain("prop_golden_dust");
    expect(restorePreflightUndo(state, res.undoSnapshot)).toBe(true);
    expect(state.clips[1].ref_asset_ids).toEqual([]);
  });

  it("writes, notifies, and consumes prompts via promptBridge", () => {
    clearPendingBridgePrompt();
    const listener = vi.fn();
    const unsub = subscribeBridgePrompt(listener);

    const payload = sendPromptToDirector("  cinematic celadon tea canister, soft rim light  ", "提示词助手");
    expect(payload).not.toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getPendingBridgePrompt()?.prompt).toBe("cinematic celadon tea canister, soft rim light");

    const consumed = consumePendingBridgePrompt();
    expect(consumed?.prompt).toBe("cinematic celadon tea canister, soft rim light");
    expect(getPendingBridgePrompt()).toBeNull();

    unsub();
  });
});
