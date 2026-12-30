import { snapTo17kPlus5, snapToMultipleOf32 } from "./agentParser";
import {
  REF2VA_MAX_REFS,
  type AccelPreset,
  type AssetTier,
  type AssetType,
  type ClipTrack,
  type HardwareTier,
  type ManifestAsset,
} from "./schema";
import type { DirectorClip, DirectorWorkspaceState } from "./state";

export interface ResolutionPreset {
  label: string;
  width: number;
  height: number;
}

export const COMMON_RESOLUTION_PRESETS: readonly ResolutionPreset[] = [
  { label: "1152×640 (16:9 旗舰)", width: 1152, height: 640 },
  { label: "896×512 (16:9 均衡)", width: 896, height: 512 },
  { label: "768×448 (16:9 轻量)", width: 768, height: 448 },
  { label: "480×832 (9:16 竖屏)", width: 480, height: 832 },
] as const;

export const VALID_FRAME_PRESETS: readonly number[] = [73, 124, 141, 175, 209] as const;

export const CLIP_DURATION_SECONDS_PRESETS = [
  { seconds: 3, frames: 73, label: "3秒（快切）" },
  { seconds: 5, frames: 124, label: "5秒（标准叙事）" },
  { seconds: 6, frames: 141, label: "6秒（舒缓运镜）" },
  { seconds: 7, frames: 175, label: "7秒（慢呼吸空镜）" },
  { seconds: 10, frames: 243, label: "10秒（长镜头上限）" },
] as const;

export function secondsToValidFrames(seconds: number): number {
  const exact = CLIP_DURATION_SECONDS_PRESETS.find((p) => p.seconds === seconds);
  if (exact) return exact.frames;
  let best: (typeof CLIP_DURATION_SECONDS_PRESETS)[number] = CLIP_DURATION_SECONDS_PRESETS[1];
  let bestDiff = Math.abs(seconds - best.seconds);
  for (const p of CLIP_DURATION_SECONDS_PRESETS) {
    const diff = Math.abs(seconds - p.seconds);
    if (diff < bestDiff) {
      best = p;
      bestDiff = diff;
    }
  }
  return best.frames;
}

export function framesToNearestSeconds(frames: number): number {
  let best: (typeof CLIP_DURATION_SECONDS_PRESETS)[number] = CLIP_DURATION_SECONDS_PRESETS[1];
  let bestDiff = Math.abs(frames - best.frames);
  for (const p of CLIP_DURATION_SECONDS_PRESETS) {
    const diff = Math.abs(frames - p.frames);
    if (diff < bestDiff) {
      best = p;
      bestDiff = diff;
    }
  }
  return best.seconds;
}

const TIME_RANGE_TOKEN_RE = /\b\d+(?:\.\d+)?\s*[-–~～至到]\s*\d+(?:\.\d+)?\s*(?:s|sec|秒)/gi;
const TIME_SPLIT_SHOT_TAG_RE = /\[Shot\s*[2-9]\d*\]/i;

export function detectTimeSplitInClipPrompt(text: string): boolean {
  const raw = String(text || "");
  if (!raw.trim()) return false;
  if (TIME_SPLIT_SHOT_TAG_RE.test(raw)) return true;
  const matches = raw.match(TIME_RANGE_TOKEN_RE);
  return Boolean(matches && matches.length >= 2);
}

export function stripTimeSplitsToSingleShot(text: string): string {
  const raw = String(text || "").trim();
  if (!raw) return raw;
  return raw
    .replace(/\[Shot\s*\d+\]\s*/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*[-–~～至到]\s*\d+(?:\.\d+)?\s*(?:s|sec|秒)\s*[:：，,、]?\s*/gi, "")
    .replace(/[;；]\s*/g, "，")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export interface PreflightStats {
  totalClips: number;
  fl2vaCount: number;
  voiceRefCount: number;
}

export interface PreflightUndoSnapshot {
  actionLabel: string;
  clips: DirectorClip[];
}

export interface ConvertRef2VAResult {
  convertedCount: number;
  undoSnapshot: PreflightUndoSnapshot;
}

export interface ClearVoiceRefsResult {
  clearedCount: number;
  undoSnapshot: PreflightUndoSnapshot;
}

function deepCloneClips(clips: DirectorClip[]): DirectorClip[] {
  return JSON.parse(JSON.stringify(clips)) as DirectorClip[];
}

function nextUniqueId(prefix: string, existingIds: Set<string>): string {
  let index = 1;
  while (true) {
    const candidate = `${prefix}_${String(index).padStart(2, "0")}`;
    if (!existingIds.has(candidate)) return candidate;
    index += 1;
  }
}

export function addAsset(
  state: DirectorWorkspaceState,
  partial?: Partial<{
    asset_id: string;
    name: string;
    type: AssetType;
    tier: AssetTier;
    prompt: string;
  }>,
): ManifestAsset {
  const existingIds = new Set(state.assets.map((a) => a.asset_id));
  const type: AssetType = partial?.type || "prop";
  const prefix = type === "voice" ? "voice" : type === "character" ? "char" : type === "scene" ? "scene" : "prop";
  const assetId =
    partial?.asset_id && !existingIds.has(partial.asset_id)
      ? partial.asset_id
      : nextUniqueId(prefix, existingIds);
  const ext = type === "voice" ? "wav" : "png";
  const asset: ManifestAsset = {
    asset_id: assetId,
    name: partial?.name || `新${type === "voice" ? "音色" : "视觉"}资产`,
    type,
    tier: partial?.tier || "hero",
    status: "pending",
    prompt:
      partial?.prompt ||
      (type === "voice"
        ? "Warm clear Mandarin voiceover, studio quality"
        : "Clean studio lighting, high detail subject"),
    prompt_zh: "",
    prompt_zh_dirty: false,
    output_rel_path: `01_assets/${assetId}.${ext}`,
    ...(type === "voice" ? {} : { candidate_prefix: `01_assets/_candidates/${assetId}` }),
  };
  state.assets.push(asset);
  return asset;
}

export function updateAssetType(asset: ManifestAsset, nextType: AssetType): void {
  asset.type = nextType;
  const ext = nextType === "voice" ? "wav" : "png";
  asset.output_rel_path = `01_assets/${asset.asset_id}.${ext}`;
  if (nextType === "voice") {
    delete asset.candidate_prefix;
  } else {
    asset.candidate_prefix = `01_assets/_candidates/${asset.asset_id}`;
  }
}

export function removeAsset(state: DirectorWorkspaceState, assetId: string): boolean {
  const idx = state.assets.findIndex((a) => a.asset_id === assetId);
  if (idx < 0) return false;
  const removed = state.assets[idx];
  state.assets.splice(idx, 1);
  if (Array.isArray(state.stale_asset_ids)) {
    state.stale_asset_ids = state.stale_asset_ids.filter((id) => id !== assetId);
  }

  for (const clip of state.clips) {
    if (Array.isArray(clip.ref_asset_ids) && clip.ref_asset_ids.includes(assetId)) {
      clip.ref_asset_ids = clip.ref_asset_ids.filter((id) => id !== assetId);
    }
    if (clip.voice_ref_asset_id === assetId) {
      clip.voice_ref_asset_id = null;
    }
    if (clip.first_frame_rel_path && clip.first_frame_rel_path === removed.output_rel_path) {
      clip.first_frame_rel_path = null;
    }
  }
  return true;
}

export function addClip(
  state: DirectorWorkspaceState,
  sceneId: string,
  partial?: Partial<{
    clip_id: string;
    track: ClipTrack;
    width: number;
    height: number;
    frames: number;
    accel_preset: AccelPreset;
    prompt: string;
  }>,
): DirectorClip {
  const existingIds = new Set(state.clips.map((c) => c.clip_id));
  const fallbackScene = sceneId || state.scenes[0]?.scene_id || "SC01";
  let num = (state.clips.length + 1) * 10;
  let clipId = partial?.clip_id || "";
  if (!clipId || existingIds.has(clipId)) {
    while (true) {
      const candidate = `SH${String(num).padStart(3, "0")}_C01`;
      if (!existingIds.has(candidate)) {
        clipId = candidate;
        break;
      }
      num += 10;
    }
  }

  const tierDefaults: Record<HardwareTier, { width: number; height: number; frames: number }> = {
    flagship_24g: { width: 1152, height: 640, frames: 124 },
    balanced_16g: { width: 896, height: 512, frames: 124 },
    entry_8g: { width: 768, height: 448, frames: 73 },
  };
  const def = tierDefaults[state.hardware_tier];
  const track: ClipTrack = partial?.track || "Ref2VA";
  const accel: AccelPreset = partial?.accel_preset || "pdd_8step";
  const firstVisualAsset = state.assets.find((a) => a.type !== "voice");

  const clip: DirectorClip = {
    clip_id: clipId,
    scene_id: fallbackScene,
    needs_update: false,
    track,
    chain_from_prev: false,
    width: snapToMultipleOf32(partial?.width ?? def.width, def.width),
    height: snapToMultipleOf32(partial?.height ?? def.height, def.height),
    frames: snapTo17kPlus5(partial?.frames ?? def.frames, def.frames),
    accel_preset: accel === "accel_cache_only" && state.hardware_tier === "entry_8g" ? "pdd_8step" : accel,
    sampler: "euler",
    steps: accel === "pdd_8step" ? 8 : 20,
    residual_forecast: false,
    ref_asset_ids: track === "Ref2VA" && firstVisualAsset ? [firstVisualAsset.asset_id] : [],
    voice_ref_asset_id: null,
    first_frame_rel_path: track === "FL2VA" && firstVisualAsset ? firstVisualAsset.output_rel_path : null,
    last_frame_rel_path: null,
    previz_rel_path: `03_previz/${clipId}.mp4`,
    final_rel_path: `04_final_shots/${clipId}.mp4`,
    prompt: partial?.prompt || "Slow cinematic camera push-in, natural lighting, crisp details",
    prompt_zh: "",
    prompt_zh_dirty: false,
    narration_zh: "",
  };
  state.clips.push(clip);
  return clip;
}

export function removeClip(state: DirectorWorkspaceState, clipId: string): boolean {
  const idx = state.clips.findIndex((c) => c.clip_id === clipId);
  if (idx < 0) return false;
  state.clips.splice(idx, 1);
  return true;
}

export function moveClipOrder(
  state: DirectorWorkspaceState,
  clipId: string,
  direction: "up" | "down",
): boolean {
  const idx = state.clips.findIndex((c) => c.clip_id === clipId);
  if (idx < 0) return false;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= state.clips.length) return false;
  const [moved] = state.clips.splice(idx, 1);
  state.clips.splice(targetIdx, 0, moved);
  return true;
}

export function enforceClipConstraints(clip: DirectorClip, hardwareTier: HardwareTier): void {
  clip.width = snapToMultipleOf32(clip.width, 1152);
  clip.height = snapToMultipleOf32(clip.height, 640);
  clip.frames = snapTo17kPlus5(clip.frames, 124);
  if (hardwareTier === "entry_8g" && clip.accel_preset === "accel_cache_only") {
    clip.accel_preset = "pdd_8step";
  }
  if (clip.accel_preset === "pdd_8step") {
    clip.sampler = "euler";
    if (clip.steps !== 4 && clip.steps !== 6 && clip.steps !== 8) {
      clip.steps = 8;
    }
    clip.residual_forecast = false;
  }
  if (clip.track === "FL2VA") {
    clip.ref_asset_ids = [];
  } else {
    const maxRefs = REF2VA_MAX_REFS[hardwareTier];
    if (Array.isArray(clip.ref_asset_ids) && clip.ref_asset_ids.length > maxRefs) {
      clip.ref_asset_ids = clip.ref_asset_ids.slice(0, maxRefs);
    }
  }
}

export function getPreflightStats(state: DirectorWorkspaceState): PreflightStats {
  let fl2vaCount = 0;
  let voiceRefCount = 0;
  for (const clip of state.clips) {
    if (clip.track === "FL2VA") fl2vaCount += 1;
    if (clip.voice_ref_asset_id) voiceRefCount += 1;
  }
  return {
    totalClips: state.clips.length,
    fl2vaCount,
    voiceRefCount,
  };
}

export function convertAllClipsToRef2VA(state: DirectorWorkspaceState): ConvertRef2VAResult {
  const undoSnapshot: PreflightUndoSnapshot = {
    actionLabel: "一键全转 Ref2VA",
    clips: deepCloneClips(state.clips),
  };

  const visualAssets = state.assets.filter((a) => a.type !== "voice");
  const pathToAssetId = new Map<string, string>();
  for (const asset of visualAssets) {
    pathToAssetId.set(asset.output_rel_path, asset.asset_id);
  }
  const maxRefs = REF2VA_MAX_REFS[state.hardware_tier];

  let convertedCount = 0;
  for (const clip of state.clips) {
    if (clip.track !== "FL2VA") continue;
    convertedCount += 1;
    clip.track = "Ref2VA";
    const nextRefs = Array.isArray(clip.ref_asset_ids) ? [...clip.ref_asset_ids] : [];
    if (clip.first_frame_rel_path) {
      const matchedId = pathToAssetId.get(clip.first_frame_rel_path);
      if (matchedId && !nextRefs.includes(matchedId)) {
        nextRefs.unshift(matchedId);
      }
    }
    if (nextRefs.length === 0 && visualAssets.length > 0) {
      nextRefs.push(visualAssets[0].asset_id);
    }
    clip.ref_asset_ids = nextRefs.slice(0, maxRefs);
    clip.first_frame_rel_path = null;
    clip.last_frame_rel_path = null;
  }

  return { convertedCount, undoSnapshot };
}

export function clearUnreadyVoiceRefs(state: DirectorWorkspaceState): ClearVoiceRefsResult {
  const undoSnapshot: PreflightUndoSnapshot = {
    actionLabel: "一键清空音频引用",
    clips: deepCloneClips(state.clips),
  };

  let clearedCount = 0;
  for (const clip of state.clips) {
    if (clip.voice_ref_asset_id) {
      clip.voice_ref_asset_id = null;
      clearedCount += 1;
    }
  }

  return { clearedCount, undoSnapshot };
}

export interface AutoBindRefsResult {
  boundCount: number;
  undoSnapshot: PreflightUndoSnapshot;
}

function extractAssetKeywords(asset: ManifestAsset): string[] {
  const keywords = new Set<string>();
  const rawName = (asset.name || "").trim();
  if (rawName) {
    for (const part of rawName.split(/[·・\-_—/｜|\s()（）【】[\],，。]+/)) {
      const clean = part.trim();
      if (!clean) continue;
      if (clean.length >= 2) {
        keywords.add(clean.toLowerCase());
      }
      // Extract 2-char Chinese core tokens (e.g. 麻雀, 凤凰, 瓦当, 山峦, 金箔, 光尘)
      if (/^[\u4e00-\u9fff]{3,}$/.test(clean)) {
        for (let i = 0; i <= clean.length - 2; i += 1) {
          const gram = clean.slice(i, i + 2);
          if (!/三视|定妆|特写|正脸|锁脸|形态|风格|背景|镜头|剪影|主定/.test(gram)) {
            keywords.add(gram);
          }
        }
      }
    }
  }
  const rawId = (asset.asset_id || "").trim().toLowerCase();
  if (rawId) {
    keywords.add(rawId);
    for (const part of rawId.split(/[_-]+/)) {
      if (part.length >= 3 && !/^(main|detail|char|character|scene|prop|asset|hero|ref)$/.test(part)) {
        keywords.add(part);
      }
    }
  }
  return Array.from(keywords);
}

export function matchVisualAssetsForClip(
  clip: Pick<DirectorClip, "prompt" | "prompt_zh" | "narration_zh">,
  visualAssets: ManifestAsset[],
  maxRefs = 4,
): string[] {
  const candidates = visualAssets.filter((a) => a.type !== "voice");
  if (candidates.length === 0) return [];

  // Prefer main turnaround over _detail when matching general mentions
  const primaryCandidates = candidates.filter((a) => !/_detail$/i.test(a.asset_id));
  const pool = primaryCandidates.length > 0 ? primaryCandidates : candidates;

  const haystack = `${clip.prompt_zh || ""} ${clip.prompt || ""} ${clip.narration_zh || ""}`.toLowerCase();
  const scored: Array<{ id: string; score: number; order: number }> = [];

  pool.forEach((asset, idx) => {
    const kws = extractAssetKeywords(asset);
    let score = 0;
    for (const kw of kws) {
      if (haystack.includes(kw)) {
        score += kw.length >= 4 ? 3 : 2;
      }
    }
    if (score > 0) {
      scored.push({ id: asset.asset_id, score, order: idx });
    }
  });

  if (scored.length > 0) {
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    return scored.slice(0, Math.max(1, maxRefs)).map((s) => s.id);
  }

  // Fallback: primary hero character + first scene (or first available visual assets)
  const fallback: string[] = [];
  const firstChar = pool.find((a) => a.type === "character");
  const firstScene = pool.find((a) => a.type === "scene");
  if (firstChar) fallback.push(firstChar.asset_id);
  if (firstScene && !fallback.includes(firstScene.asset_id)) fallback.push(firstScene.asset_id);
  for (const a of pool) {
    if (fallback.length >= Math.min(2, Math.max(1, maxRefs))) break;
    if (!fallback.includes(a.asset_id)) fallback.push(a.asset_id);
  }
  return fallback.slice(0, Math.max(1, maxRefs));
}

export function autoBindClipRefAssets(
  state: DirectorWorkspaceState,
  options?: { approvedAssetIds?: Set<string> },
): AutoBindRefsResult {
  const undoSnapshot: PreflightUndoSnapshot = {
    actionLabel: "一键自动挂载分镜参考图",
    clips: deepCloneClips(state.clips),
  };

  const allVisual = state.assets.filter((a) => a.type !== "voice");
  const validVisualIds = new Set(allVisual.map((a) => a.asset_id));
  const pool =
    options?.approvedAssetIds && options.approvedAssetIds.size > 0
      ? allVisual.filter((a) => options.approvedAssetIds!.has(a.asset_id))
      : allVisual;

  const maxRefs = Math.min(4, REF2VA_MAX_REFS[state.hardware_tier]);
  let boundCount = 0;

  if (pool.length === 0) {
    return { boundCount: 0, undoSnapshot };
  }

  for (const clip of state.clips) {
    if (clip.track !== "Ref2VA") continue;
    const existingValid = (clip.ref_asset_ids || []).filter((id) =>
      options?.approvedAssetIds && options.approvedAssetIds.size > 0
        ? options.approvedAssetIds.has(id)
        : validVisualIds.has(id),
    );
    if (existingValid.length > 0) continue;

    const matched = matchVisualAssetsForClip(clip, pool, maxRefs);
    if (matched.length > 0) {
      clip.ref_asset_ids = matched;
      boundCount += 1;
    }
  }

  return { boundCount, undoSnapshot };
}

export interface SplitMultiShotResult {
  splitCount: number;
  addedClipCount: number;
  undoSnapshot: PreflightUndoSnapshot;
}

const MULTI_SHOT_TAG_RE = /\[Shot\s*2\]/i;
const SHOT_SPLIT_RE = /\[Shot\s*\d+\]\s*/gi;

function splitH3PromptIntoSingleShots(rawPrompt: string): string[] {
  const text = (rawPrompt || "").trim();
  const hasH3Headers =
    text.includes("integrated_multimodal_description:") &&
    text.includes("overall_soundscape:") &&
    text.includes("non_diegetic_music:");

  if (!hasH3Headers) {
    const parts = text
      .split(SHOT_SPLIT_RE)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length >= 2 ? parts : [text];
  }

  const descIdx = text.indexOf("integrated_multimodal_description:");
  const soundIdx = text.indexOf("overall_soundscape:");
  const musicIdx = text.indexOf("non_diegetic_music:");

  const descBody = text
    .slice(descIdx + "integrated_multimodal_description:".length, soundIdx)
    .trim();
  const tailSections = text.slice(soundIdx).trim();

  // Preserve any leading [Visual Style: ...] line if present before [Shot 1]
  const stylePrefixMatch = /^(\[Visual Style:[^\]]*\])\s*/i.exec(descBody);
  const stylePrefix = stylePrefixMatch ? `${stylePrefixMatch[1]}\n` : "";
  const bodyWithoutStyle = stylePrefixMatch ? descBody.slice(stylePrefixMatch[0].length) : descBody;

  const shotSegments = bodyWithoutStyle
    .split(SHOT_SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);

  if (shotSegments.length < 2 || musicIdx < 0) {
    return [text];
  }

  return shotSegments.map(
    (seg) => `integrated_multimodal_description:\n${stylePrefix}${seg}\n${tailSections}`,
  );
}

function splitZhPromptForShots(rawZh: string | undefined, count: number): string[] {
  const zh = (rawZh || "").trim();
  if (!zh || count <= 1) return Array(count).fill(zh);
  const parts = zh
    .split(/(?:[;；。\n]?\s*(?:\[Shot\s*\d+\]|镜头\s*\d+\s*[:：]?))/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length >= count) {
    return parts.slice(0, count);
  }
  return Array.from({ length: count }, (_, idx) => `${zh}（拆镜 ${idx + 1}/${count}）`);
}

export function splitMultiShotLongClips(state: DirectorWorkspaceState): SplitMultiShotResult {
  const undoSnapshot: PreflightUndoSnapshot = {
    actionLabel: "一键拆分多镜长镜头",
    clips: deepCloneClips(state.clips),
  };

  const usedIds = new Set(state.clips.map((c) => c.clip_id));
  const nextClips: DirectorClip[] = [];
  const staleToAdd: string[] = [];
  let splitCount = 0;
  let addedClipCount = 0;

  for (const clip of state.clips) {
    const isMultiShotLong =
      clip.frames >= 141 && MULTI_SHOT_TAG_RE.test(clip.prompt || "");
    if (!isMultiShotLong) {
      nextClips.push(clip);
      continue;
    }

    const splitPrompts = splitH3PromptIntoSingleShots(clip.prompt || "");
    if (splitPrompts.length < 2) {
      // Fallback: shorten frames cleanly to 124f if [Shot 2] couldn't be cleanly segmented
      clip.frames = 124;
      clip.prompt = (clip.prompt || "").replace(/\[Shot\s*2\]/gi, "");
      nextClips.push(clip);
      staleToAdd.push(clip.clip_id);
      splitCount += 1;
      continue;
    }

    const perClipFrames = snapTo17kPlus5(
      Math.max(73, Math.min(124, Math.round(clip.frames / splitPrompts.length))),
      73,
    );
    const zhParts = splitZhPromptForShots(clip.prompt_zh, splitPrompts.length);

    splitPrompts.forEach((promptText, idx) => {
      if (idx === 0) {
        const updatedFirst: DirectorClip = {
          ...clip,
          frames: perClipFrames,
          prompt: promptText,
          ...(zhParts[0] ? { prompt_zh: zhParts[0] } : {}),
        };
        nextClips.push(updatedFirst);
        staleToAdd.push(updatedFirst.clip_id);
      } else {
        const suffixChar = String.fromCharCode(97 + idx); // b, c, d...
        let candidateId = `${clip.clip_id}_${suffixChar}`;
        let counter = 2;
        while (usedIds.has(candidateId)) {
          candidateId = `${clip.clip_id}_${suffixChar}${counter}`;
          counter += 1;
        }
        usedIds.add(candidateId);
        const cloned: DirectorClip = {
          ...JSON.parse(JSON.stringify(clip)),
          clip_id: candidateId,
          frames: perClipFrames,
          prompt: promptText,
          ...(zhParts[idx] ? { prompt_zh: zhParts[idx] } : {}),
          previz_rel_path: `03_previz/${candidateId}.mp4`,
          final_rel_path: `04_final_shots/${candidateId}.mp4`,
        };
        nextClips.push(cloned);
        staleToAdd.push(candidateId);
        addedClipCount += 1;
      }
    });
    splitCount += 1;
  }

  if (splitCount > 0) {
    state.clips = nextClips;
    const nextStale = new Set(state.stale_clip_ids || []);
    staleToAdd.forEach((id) => nextStale.add(id));
    state.stale_clip_ids = Array.from(nextStale);
  }

  return { splitCount, addedClipCount, undoSnapshot };
}

export function restorePreflightUndo(
  state: DirectorWorkspaceState,
  snapshot: PreflightUndoSnapshot | null,
): boolean {
  if (!snapshot) return false;
  state.clips = deepCloneClips(snapshot.clips);
  return true;
}

export { snapTo17kPlus5, snapToMultipleOf32 };
