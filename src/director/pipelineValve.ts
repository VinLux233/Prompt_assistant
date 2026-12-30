import { enforceCharacterTurnaroundPrompt } from "./agentParser";
import type { CanvasLayoutState } from "./canvasLayout";
import type { ManifestAsset } from "./schema";
import { parseUnifiedScript, serializeScenesToUnifiedScript } from "./scriptMarkup";
import type { DirectorClip, DirectorScene, DirectorWorkspaceState } from "./state";
import { applyVisualStyleToPrompt } from "./visualStyle";

export type PipelineResetMode = "clips_only" | "assets_and_clips" | "clear_all_downstream";

export interface PipelineValveUndoSnapshot {
  mode: PipelineResetMode;
  scenes: DirectorScene[];
  assets: ManifestAsset[];
  clips: DirectorClip[];
  canvas_layout?: CanvasLayoutState;
  stale_asset_ids: string[];
  stale_clip_ids: string[];
}

export interface PipelineResetResult {
  mode: PipelineResetMode;
  sceneCount: number;
  assetCount: number;
  clearedClipCount: number;
  staleAssetIds: string[];
  undoSnapshot: PipelineValveUndoSnapshot;
}

export function markAssetsStale(state: DirectorWorkspaceState, assetIds: string[]): void {
  const next = new Set(state.stale_asset_ids || []);
  for (const id of assetIds) {
    if (id && id.trim()) next.add(id.trim());
  }
  state.stale_asset_ids = Array.from(next);
}

export function clearAssetStale(state: DirectorWorkspaceState, assetId: string): void {
  if (!state.stale_asset_ids || state.stale_asset_ids.length === 0) return;
  state.stale_asset_ids = state.stale_asset_ids.filter((id) => id !== assetId);
}

export function markClipsStale(state: DirectorWorkspaceState, clipIds: string[]): void {
  const next = new Set(state.stale_clip_ids || []);
  for (const id of clipIds) {
    if (id && id.trim()) next.add(id.trim());
  }
  state.stale_clip_ids = Array.from(next);
}

export function clearClipStale(state: DirectorWorkspaceState, clipId: string): void {
  if (!state.stale_clip_ids || state.stale_clip_ids.length === 0) return;
  state.stale_clip_ids = state.stale_clip_ids.filter((id) => id !== clipId);
}

function buildBaselineAssetPrompt(
  name: string,
  assetId: string,
  type: ManifestAsset["type"],
  state: DirectorWorkspaceState,
): { prompt: string; prompt_zh: string } {
  if (type === "voice") {
    return {
      prompt: `Warm natural Mandarin Chinese voiceover reference for ${name}`,
      prompt_zh: `${name} 旁白音色参考音频`,
    };
  }
  if (type === "character") {
    const rawEn = `Full-body character turnaround sheet for ${name}, front side and back views aligned, plain solid neutral light-gray studio backdrop, sharp material details.`;
    const en = applyVisualStyleToPrompt(
      enforceCharacterTurnaroundPrompt("character", assetId, rawEn),
      state.visual_style,
      "character",
    );
    return {
      prompt: en,
      prompt_zh: `${name} 角色全身三视图定妆卡（左正面、中侧面、右背面，纯中性浅灰无缝影棚背景）`,
    };
  }
  if (type === "scene") {
    const rawEn = `Wide cinematic empty architectural and landscape establishing vista of ${name}, monumental true architectural scale, rich foreground-midground-background depth, atmospheric lighting, empty environment with zero human figures or characters.`;
    return {
      prompt: applyVisualStyleToPrompt(rawEn, state.visual_style, "scene"),
      prompt_zh: `${name} 大广角纯空镜全场景建立镜头（无人物无角色），展现宏伟真实建筑尺度、空间纵深与环境氛围光影。`,
    };
  }
  const rawEn = `Isolated studio macro shot of a single inanimate prop object (${name}), centered on a pure solid seamless studio backdrop, crisp surface craftsmanship and specular highlights, single object only with zero human figures or characters.`;
  return {
    prompt: applyVisualStyleToPrompt(rawEn, state.visual_style, "prop"),
    prompt_zh: `${name} 独立影棚微距道具设定（纯色无缝影棚背景，仅展示单个物体本身，无人物无背景，聚焦主体工艺与材质细节）`,
  };
}

/**
 * Single-Source-of-Truth Reset Valve anchored on `state.unified_script` (+ `visual_style`).
 * Safe-archive semantics: never deletes HDD files; marks rebuilt visual assets as `pending`
 * and appends their IDs to `state.stale_asset_ids` so the Infinite Canvas highlights them for regeneration.
 */
export function resetDownstreamFromUnifiedScript(
  state: DirectorWorkspaceState,
  mode: PipelineResetMode,
  options?: { preserveLockedScenes?: boolean },
): PipelineResetResult {
  const undoSnapshot: PipelineValveUndoSnapshot = {
    mode,
    scenes: JSON.parse(JSON.stringify(state.scenes || [])) as DirectorScene[],
    assets: JSON.parse(JSON.stringify(state.assets || [])) as ManifestAsset[],
    clips: JSON.parse(JSON.stringify(state.clips || [])) as DirectorClip[],
    canvas_layout: state.canvas_layout
      ? (JSON.parse(JSON.stringify(state.canvas_layout)) as CanvasLayoutState)
      : undefined,
    stale_asset_ids: [...(state.stale_asset_ids || [])],
    stale_clip_ids: [...(state.stale_clip_ids || [])],
  };

  // Auto-hydrate unified_script from existing scenes[] if empty so we never wipe a project blank
  if (!(state.unified_script || "").trim() && state.scenes.length > 0) {
    state.unified_script = serializeScenesToUnifiedScript(state.scenes);
  }

  const parsed = parseUnifiedScript(state.unified_script || "", {
    unitId: state.active_unit_id,
  });

  // 1. Rebuild scenes anchored on unified_script (preserving locked scenes when requested)
  if (parsed.scenes.length > 0) {
    const existingById = new Map(state.scenes.map((s) => [s.scene_id, s]));
    const preserveLocked = options?.preserveLockedScenes ?? true;
    state.scenes = parsed.scenes.map((ps) => {
      const existing = existingById.get(ps.scene_id);
      if (preserveLocked && existing?.locked) {
        return existing;
      }
      return {
        scene_id: ps.scene_id,
        ...(ps.unit_id ? { unit_id: ps.unit_id } : {}),
        title: ps.title,
        script: ps.script,
        locked: false,
        needs_update: false,
      };
    });
  }

  // 2. Always clear stale clips in both modes (will be rebuilt cleanly with latest Skills)
  const clearedClipCount = state.clips.length;
  state.clips = [];
  state.stale_clip_ids = [];

  // 3. Rebuild clean assets in `assets_and_clips` mode (safe archive: old files stay on HDD, flagged stale on canvas)
  let staleAssetIds: string[] = [...(state.stale_asset_ids || [])];
  if (mode === "clear_all_downstream") {
    state.assets = [];
    staleAssetIds = [];
    state.stale_asset_ids = [];
    state.canvas_layout = undefined;
  } else if (mode === "assets_and_clips") {
    if (parsed.assets.length > 0) {
      const prevById = new Map(state.assets.map((a) => [a.asset_id, a]));
      const prevByTypeName = new Map(
        state.assets.map((a) => [`${a.type}:${(a.name || "").trim().toLowerCase()}`, a]),
      );
      const rebuilt: ManifestAsset[] = parsed.assets.map((pa) => {
        const existing =
          prevById.get(pa.asset_id) ||
          prevByTypeName.get(`${pa.type}:${(pa.name || "").trim().toLowerCase()}`);
        const isVoice = pa.type === "voice";
        // Preserve existing rich AI-written prompt/prompt_zh when asset matches; only fall back to starter template for brand-new tags
        let prompt: string;
        let prompt_zh: string;
        const existingPrompt = (existing?.prompt || "").trim();
        if (existing && existingPrompt.length >= 30) {
          prompt = isVoice
            ? existingPrompt
            : applyVisualStyleToPrompt(existingPrompt, state.visual_style, pa.type);
          prompt_zh = existing.prompt_zh || `${pa.name}`;
        } else {
          const baseline = buildBaselineAssetPrompt(pa.name, pa.asset_id, pa.type, state);
          prompt = baseline.prompt;
          prompt_zh = baseline.prompt_zh;
        }
        return {
          asset_id: pa.asset_id,
          name: pa.name,
          type: pa.type,
          tier: pa.tier,
          status: "pending",
          prompt,
          prompt_zh,
          prompt_zh_dirty: false,
          output_rel_path: isVoice ? `01_assets/${pa.asset_id}.wav` : `01_assets/${pa.asset_id}.png`,
          ...(isVoice ? {} : { candidate_prefix: `01_assets/_candidates/${pa.asset_id}` }),
        };
      });
      state.assets = rebuilt;
      staleAssetIds = rebuilt.filter((a) => a.type !== "voice").map((a) => a.asset_id);
    } else {
      // No @ tags in unified_script: preserve existing assets safely and mark visual ones stale
      for (const a of state.assets) {
        if (a.type !== "voice") {
          a.status = "pending";
        }
      }
      staleAssetIds = state.assets.filter((a) => a.type !== "voice").map((a) => a.asset_id);
    }
    state.stale_asset_ids = [...staleAssetIds];
    state.canvas_layout = undefined;
  }

  return {
    mode,
    sceneCount: state.scenes.length,
    assetCount: state.assets.length,
    clearedClipCount,
    staleAssetIds,
    undoSnapshot,
  };
}

export function restorePipelineValveUndo(
  state: DirectorWorkspaceState,
  snapshot: PipelineValveUndoSnapshot | null,
): boolean {
  if (!snapshot) return false;
  state.scenes = JSON.parse(JSON.stringify(snapshot.scenes)) as DirectorScene[];
  state.assets = JSON.parse(JSON.stringify(snapshot.assets)) as ManifestAsset[];
  state.clips = JSON.parse(JSON.stringify(snapshot.clips)) as DirectorClip[];
  state.canvas_layout = snapshot.canvas_layout
    ? (JSON.parse(JSON.stringify(snapshot.canvas_layout)) as CanvasLayoutState)
    : undefined;
  state.stale_asset_ids = [...snapshot.stale_asset_ids];
  state.stale_clip_ids = [...snapshot.stale_clip_ids];
  return true;
}
