import axios from "axios";

import {
  applyNarrationToH3Prompt,
  buildAgentSystemPrompt,
  buildEnToZhTranslatorUserPrompt,
  buildEpisodePlannerUserPrompt,
  buildProjectAssetUserPrompt,
  buildSceneExpanderUserPrompt,
  buildSceneStoryboardUserPrompt,
  buildUnitBeatPlannerUserPrompt,
  buildZhToEnCompilerUserPrompt,
  enforceCharacterTurnaroundPrompt,
  extractJsonPayload,
  normalizeClipsFromAgent,
} from "./agentParser";
import type { CanvasLayoutState } from "./canvasLayout";
import {
  applyVisualStyleToPrompt,
  type VisualStyleConfig,
} from "./visualStyle";
import type { LivingSpecContext } from "./skills";
import { lintManifest } from "./linter";
import {
  ASSET_TYPES,
  GENRE_PRESETS,
  REF2VA_MAX_REFS,
  SCHEMA_VERSION,
  type AccelPreset,
  type AssetType,
  type GenrePreset,
  type HardwareTier,
  type ManifestAsset,
  type ManifestClip,
  type ProjectManifest,
} from "./schema";

export interface DirectorScene {
  scene_id: string;
  unit_id?: string;
  title: string;
  script: string;
  locked: boolean;
  needs_update: boolean;
}

export interface DirectorClip extends ManifestClip {
  scene_id: string;
  unit_id?: string;
  needs_update: boolean;
}

export type DirectorAgentRole =
  | "screenwriter"
  | "asset_coordinator"
  | "storyboard_director"
  | "qa_reviewer";

export interface DirectorAgentLog {
  role: DirectorAgentRole;
  scene_id: string | null;
  engine: "mock" | "byok";
  summary: string;
  timestamp: string;
}

export interface DirectorAIConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface CoCreationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  engine?: "mock" | "byok";
  timestamp: string;
}

export interface SceneUndoSnapshot {
  role: DirectorAgentRole;
  scene_id: string;
  scene_title: string;
  scene_script: string;
  scene_needs_update: boolean;
  scene_clips: DirectorClip[];
  all_scenes?: DirectorScene[];
  all_clips?: DirectorClip[];
}

export interface DirectorAgentError {
  role: DirectorAgentRole | "co_creation";
  scene_id: string | null;
  message: string;
  rawText?: string;
}

export interface CoCreationSyncPayload {
  title?: string;
  genre_preset?: GenrePreset;
  creative_brief?: string;
  scenes?: Array<{
    scene_id?: string;
    title?: string;
    script: string;
  }>;
}

export interface CoCreationSyncResult {
  updatedSceneIds: string[];
  addedSceneIds: string[];
  skippedLockedSceneIds: string[];
}

export interface EpisodeUnit {
  unit_id: string;
  title: string;
  summary: string;
  hook?: string;
}

export const TARGET_DURATION_OPTIONS = [60, 90, 120, 180] as const;

export interface DirectorWorkspaceState {
  project_id: string;
  title: string;
  genre_preset: GenrePreset;
  hardware_tier: HardwareTier;
  creative_brief: string;
  target_duration_sec: number;
  episode_units: EpisodeUnit[];
  active_unit_id: string | null;
  scenes: DirectorScene[];
  assets: ManifestAsset[];
  clips: DirectorClip[];
  agent_logs: DirectorAgentLog[];
  coCreationMessages: CoCreationMessage[];
  unified_script?: string;
  local_project_root?: string;
  visual_style?: VisualStyleConfig;
  canvas_layout?: CanvasLayoutState;
  stale_asset_ids?: string[];
  stale_clip_ids?: string[];
  lastAgentUndo: SceneUndoSnapshot | null;
  lastAgentError: DirectorAgentError | null;
}

export const GENRE_LABELS: Record<GenrePreset, string> = {
  film: "电影大片 (film)",
  tv_series: "剧集叙事 (tv_series)",
  commercial_tvc: "品牌 TVC (commercial_tvc)",
  commercial_ecom: "电商带货 (commercial_ecom)",
  short_drama: "竖屏短剧 (short_drama)",
};

export const HARDWARE_LABELS: Record<HardwareTier, string> = {
  flagship_24g: "旗舰 24G (最多 9 图)",
  balanced_16g: "均衡 16G (最多 9 图)",
  entry_8g: "入门 8G (最多 3 图，禁 cache_only)",
};

const TIER_DEFAULT_RESOLUTION: Record<
  HardwareTier,
  { width: number; height: number; frames: number }
> = {
  flagship_24g: { width: 1152, height: 640, frames: 124 },
  balanced_16g: { width: 960, height: 544, frames: 107 },
  entry_8g: { width: 832, height: 480, frames: 73 },
};

function nowTime(): string {
  return new Date().toISOString().slice(11, 19);
}

export function createDemoWorkspaceState(): DirectorWorkspaceState {
  return {
    project_id: "tea_tvc_demo",
    title: "青瓷茶罐 TVC 单镜最小闭环",
    genre_preset: "commercial_tvc",
    hardware_tier: "flagship_24g",
    creative_brief: "极简东方禅意茶室，清晨微光与轻柔茶雾，突出青瓷茶罐质感与沉稳旁白。",
    target_duration_sec: 90,
    episode_units: [],
    active_unit_id: null,
    scenes: [
      {
        scene_id: "SC01",
        title: "场次 1：深色石台茶罐特写",
        script: "清晨柔光勾勒青瓷茶罐釉面，镜头缓慢推近，一缕细腻热茶蒸汽缓缓升起。",
        locked: true,
        needs_update: false,
      },
      {
        scene_id: "SC02",
        title: "场次 2：阳光茶室全景与旁白",
        script: "阳光穿透障子门洒入极简茶室，青瓷茶罐静置原木茶席中央，镜头缓缓横摇并响起旁白。",
        locked: true,
        needs_update: false,
      },
    ],
    assets: [
      {
        asset_id: "prod_tea_can",
        name: "青瓷茶罐",
        type: "prop",
        tier: "hero",
        status: "pending",
        prompt: "Minimalist celadon tea canister on dark slate table, soft studio rim light",
        output_rel_path: "01_assets/prod_tea_can.png",
        candidate_prefix: "01_assets/_candidates/prod_tea_can",
      },
      {
        asset_id: "scene_tea_room",
        name: "极简茶室",
        type: "scene",
        tier: "hero",
        status: "approved",
        prompt: "Quiet modern tea room, morning sunlight through shoji screen",
        output_rel_path: "01_assets/scene_tea_room.png",
        candidate_prefix: "01_assets/_candidates/scene_tea_room",
      },
      {
        asset_id: "voice_narrator",
        name: "旁白音色",
        type: "voice",
        tier: "hero",
        status: "approved",
        prompt: "Calm warm Mandarin narrator voiceover",
        output_rel_path: "01_assets/voice_narrator.wav",
      },
    ],
    clips: [
      {
        scene_id: "SC01",
        needs_update: false,
        clip_id: "SH010_C01",
        track: "FL2VA",
        chain_from_prev: false,
        width: 1152,
        height: 640,
        frames: 124,
        accel_preset: "pdd_8step",
        sampler: "euler",
        steps: 8,
        residual_forecast: false,
        ref_asset_ids: [],
        voice_ref_asset_id: null,
        first_frame_rel_path: "01_assets/prod_tea_can.png",
        last_frame_rel_path: null,
        previz_rel_path: "03_previz/SH010_C01.mp4",
        final_rel_path: "04_final_shots/SH010_C01.mp4",
        prompt: "Slow dolly-in toward the celadon tea canister, subtle steam drifting upward",
      },
      {
        scene_id: "SC02",
        needs_update: false,
        clip_id: "SH020_C01",
        track: "Ref2VA",
        chain_from_prev: false,
        width: 1152,
        height: 640,
        frames: 124,
        accel_preset: "accel_balanced",
        sampler: "euler",
        steps: 20,
        residual_forecast: false,
        ref_asset_ids: ["prod_tea_can", "scene_tea_room"],
        voice_ref_asset_id: "voice_narrator",
        first_frame_rel_path: null,
        last_frame_rel_path: null,
        previz_rel_path: "03_previz/SH020_C01.mp4",
        final_rel_path: "04_final_shots/SH020_C01.mp4",
        prompt: "Tea canister placed inside the sunlit tea room, gentle camera pan",
      },
    ],
    agent_logs: [],
    coCreationMessages: [],
    lastAgentUndo: null,
    lastAgentError: null,
  };
}

export function updateSceneScript(
  state: DirectorWorkspaceState,
  sceneId: string,
  newScript: string,
): void {
  const scene = state.scenes.find((s) => s.scene_id === sceneId);
  if (!scene) return;
  if (scene.script === newScript) return;

  scene.script = newScript;
  if (scene.locked) {
    scene.needs_update = true;
    for (const clip of state.clips) {
      if (clip.scene_id === sceneId) {
        clip.needs_update = true;
      }
    }
  }
}

export function toggleSceneLock(state: DirectorWorkspaceState, sceneId: string): void {
  const scene = state.scenes.find((s) => s.scene_id === sceneId);
  if (!scene) return;
  scene.locked = !scene.locked;
}

export function addEpisodeUnit(
  state: DirectorWorkspaceState,
  partial?: Partial<{ unit_id: string; title: string; summary: string }>,
): EpisodeUnit {
  if (!Array.isArray(state.episode_units)) {
    state.episode_units = [];
  }
  const used = new Set(state.episode_units.map((u) => u.unit_id));
  let idx = state.episode_units.length + 1;
  let unitId = partial?.unit_id?.trim() || "";
  if (!unitId || used.has(unitId)) {
    while (used.has(`EP${String(idx).padStart(2, "0")}`)) {
      idx += 1;
    }
    unitId = `EP${String(idx).padStart(2, "0")}`;
  }
  const unit: EpisodeUnit = {
    unit_id: unitId,
    title: partial?.title?.trim() || `第 ${idx} 集 / 单元`,
    summary: partial?.summary?.trim() || "",
  };
  state.episode_units.push(unit);
  if (!state.active_unit_id) {
    state.active_unit_id = unit.unit_id;
  }
  return unit;
}

export function removeEpisodeUnit(state: DirectorWorkspaceState, unitId: string): boolean {
  if (!Array.isArray(state.episode_units)) return false;
  const idx = state.episode_units.findIndex((u) => u.unit_id === unitId);
  if (idx < 0) return false;
  state.episode_units.splice(idx, 1);
  if (state.active_unit_id === unitId) {
    state.active_unit_id = state.episode_units[0]?.unit_id ?? null;
  }
  return true;
}

export function resolveItemUnitId(
  item: { unit_id?: string },
  state: Pick<DirectorWorkspaceState, "active_unit_id" | "episode_units">,
): string {
  if (item.unit_id && item.unit_id.trim()) {
    return item.unit_id.trim();
  }
  return state.active_unit_id || state.episode_units?.[0]?.unit_id || "EP01";
}

export function getScenesForUnit(
  state: DirectorWorkspaceState,
  unitId?: string | null,
): DirectorScene[] {
  const target = unitId || state.active_unit_id || state.episode_units?.[0]?.unit_id || "EP01";
  return state.scenes.filter((s) => resolveItemUnitId(s, state) === target);
}

export function getClipsForUnit(
  state: DirectorWorkspaceState,
  unitId?: string | null,
): DirectorClip[] {
  const target = unitId || state.active_unit_id || state.episode_units?.[0]?.unit_id || "EP01";
  return state.clips.filter((c) => {
    if (c.unit_id) return c.unit_id === target;
    const ownerScene = state.scenes.find((s) => s.scene_id === c.scene_id);
    if (ownerScene) return resolveItemUnitId(ownerScene, state) === target;
    return resolveItemUnitId(c, state) === target;
  });
}

export function addScene(state: DirectorWorkspaceState): DirectorScene {
  const activeUnit = state.active_unit_id || state.episode_units?.[0]?.unit_id || undefined;
  const usedIds = new Set(state.scenes.map((s) => s.scene_id));
  const prefix = state.episode_units.length > 1 && activeUnit ? `${activeUnit}_SC` : "SC";
  let nextNum = state.scenes.length + 1;
  while (usedIds.has(`${prefix}${String(nextNum).padStart(2, "0")}`)) {
    nextNum += 1;
  }
  const sceneId = `${prefix}${String(nextNum).padStart(2, "0")}`;
  const scene: DirectorScene = {
    scene_id: sceneId,
    ...(activeUnit ? { unit_id: activeUnit } : {}),
    title: `场次 ${nextNum}：新场次`,
    script: "请填写本场剧本动作、主体与光影描述。",
    locked: false,
    needs_update: false,
  };
  state.scenes.push(scene);
  return scene;
}

export function applyHardwareTier(state: DirectorWorkspaceState, tier: HardwareTier): void {
  state.hardware_tier = tier;
  const maxRefs = REF2VA_MAX_REFS[tier];
  for (const clip of state.clips) {
    if (tier === "entry_8g" && clip.accel_preset === "accel_cache_only") {
      clip.accel_preset = "pdd_8step";
      clip.sampler = "euler";
      clip.steps = 8;
      clip.residual_forecast = false;
    }
    if (clip.track === "Ref2VA" && clip.ref_asset_ids && clip.ref_asset_ids.length > maxRefs) {
      clip.ref_asset_ids = clip.ref_asset_ids.slice(0, maxRefs);
    }
  }
}

function isBYOKReady(cfg: DirectorAIConfig | null | undefined): cfg is DirectorAIConfig {
  if (!cfg || !cfg.enabled) return false;
  const url = (cfg.baseUrl || "").trim();
  const model = (cfg.model || "").trim();
  const key = (cfg.apiKey || "").trim();
  if (!url || !model) return false;
  const isLocal = url.includes("localhost") || url.includes("127.0.0.1");
  return isLocal || key.length > 0;
}

async function callBYOKMessages(
  cfg: DirectorAIConfig,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
): Promise<string> {
  const endpoint = `${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }
  const resp = await axios.post(
    endpoint,
    {
      model: cfg.model,
      temperature: 0.4,
      messages,
    },
    { headers, timeout: 120000 },
  );
  const content = resp?.data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("模型返回为空");
  }
  return content.trim();
}

function pushLog(
  state: DirectorWorkspaceState,
  role: DirectorAgentRole,
  sceneId: string | null,
  engine: "mock" | "byok",
  summary: string,
): void {
  state.agent_logs.unshift({
    role,
    scene_id: sceneId,
    engine,
    summary,
    timestamp: nowTime(),
  });
}

function captureSceneSnapshot(
  state: DirectorWorkspaceState,
  role: DirectorAgentRole,
  scene: DirectorScene,
): void {
  state.lastAgentUndo = {
    role,
    scene_id: scene.scene_id,
    scene_title: scene.title,
    scene_script: scene.script,
    scene_needs_update: scene.needs_update,
    scene_clips: state.clips
      .filter((c) => c.scene_id === scene.scene_id)
      .map((c) => ({ ...c, ref_asset_ids: [...(c.ref_asset_ids ?? [])] })),
  };
}

function buildLivingSpecContext(state: DirectorWorkspaceState): LivingSpecContext {
  const locked = state.scenes.filter((s) => s.locked);
  const lockedSummary = locked
    .map((s) => `[${s.scene_id}] ${s.title}: ${s.script}`)
    .join("\n");
  return {
    title: state.title,
    genre_preset: state.genre_preset,
    hardware_tier: state.hardware_tier,
    creative_brief:
      state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
        ? `${state.creative_brief || ""}\n【全局画面风格铁律：${state.visual_style.name_zh}】${state.visual_style.prompt_zh || state.visual_style.prompt_en}`.trim()
        : state.creative_brief,
    lockedScenesSummary: lockedSummary || undefined,
  };
}

function captureOutlineSnapshot(state: DirectorWorkspaceState): void {
  state.lastAgentUndo = {
    role: "screenwriter",
    scene_id: "OUTLINE",
    scene_title: state.title,
    scene_script: state.creative_brief,
    scene_needs_update: false,
    scene_clips: [],
    all_scenes: state.scenes.map((s) => ({ ...s })),
    all_clips: state.clips.map((c) => ({ ...c, ref_asset_ids: [...(c.ref_asset_ids ?? [])] })),
  };
}

export function undoLastAgentRewrite(state: DirectorWorkspaceState): boolean {
  const snap = state.lastAgentUndo;
  if (!snap) return false;

  if (snap.all_scenes) {
    state.scenes = snap.all_scenes.map((s) => ({ ...s }));
    if (snap.all_clips) {
      state.clips = snap.all_clips.map((c) => ({ ...c, ref_asset_ids: [...(c.ref_asset_ids ?? [])] }));
    }
    state.lastAgentUndo = null;
    return true;
  }

  const scene = state.scenes.find((s) => s.scene_id === snap.scene_id);
  if (scene) {
    scene.title = snap.scene_title;
    scene.script = snap.scene_script;
    scene.needs_update = snap.scene_needs_update;
  }

  const otherClips = state.clips.filter((c) => c.scene_id !== snap.scene_id);
  state.clips = [...otherClips, ...snap.scene_clips];
  state.lastAgentUndo = null;
  return true;
}

export function clearCoCreationMessages(state: DirectorWorkspaceState): void {
  state.coCreationMessages = [];
  state.lastAgentError = null;
}

export async function sendCoCreationMessage(
  state: DirectorWorkspaceState,
  userText: string,
  aiConfig: DirectorAIConfig | null = null,
  customSkill?: string | null,
): Promise<CoCreationMessage> {
  const cleaned = userText.trim();
  if (!cleaned) {
    throw new Error("请输入共创想法");
  }
  state.lastAgentError = null;

  state.coCreationMessages.push({
    id: `msg_${Date.now()}_u`,
    role: "user",
    content: cleaned,
    timestamp: nowTime(),
  });

  let reply = `建议按 ${state.genre_preset} 节奏切入：1) 开场用强冲突或视觉奇观建立悬念；2) 中段聚焦核心道具/人物微表情推进反转。请配置 AI 模型 API Key 以启用完整多轮编剧共创。`;
  let engine: "mock" | "byok" = "mock";

  if (isBYOKReady(aiConfig)) {
    try {
      const history = state.coCreationMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const systemPrompt = buildAgentSystemPrompt(
        "co_creation",
        state.genre_preset,
        buildLivingSpecContext(state),
        customSkill,
      );
      reply = await callBYOKMessages(aiConfig, [
        { role: "system", content: systemPrompt },
        ...history,
      ]);
      engine = "byok";
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      state.lastAgentError = {
        role: "co_creation",
        scene_id: null,
        message: `BYOK 共创请求失败：${errMsg}`,
      };
    }
  }

  const assistantMsg: CoCreationMessage = {
    id: `msg_${Date.now()}_a`,
    role: "assistant",
    content: reply,
    engine,
    timestamp: nowTime(),
  };
  state.coCreationMessages.push(assistantMsg);
  return assistantMsg;
}

export function syncCoCreationToSpecAndScenes(
  state: DirectorWorkspaceState,
  payload: CoCreationSyncPayload,
): CoCreationSyncResult {
  captureOutlineSnapshot(state);

  if (payload.title && payload.title.trim()) {
    state.title = payload.title.trim();
  }
  if (
    payload.genre_preset &&
    (GENRE_PRESETS as readonly string[]).includes(payload.genre_preset)
  ) {
    state.genre_preset = payload.genre_preset;
  }
  if (payload.creative_brief && payload.creative_brief.trim()) {
    state.creative_brief = payload.creative_brief.trim();
  }

  const lockedScenes = state.scenes.filter((s) => s.locked);
  const lockedIds = new Set(lockedScenes.map((s) => s.scene_id));
  const prevUnlockedIds = new Set(state.scenes.filter((s) => !s.locked).map((s) => s.scene_id));

  const updatedSceneIds: string[] = [];
  const addedSceneIds: string[] = [];
  const skippedLockedSceneIds: string[] = [];

  const incomingScenes = payload.scenes ?? [];
  if (incomingScenes.length === 0) {
    return { updatedSceneIds, addedSceneIds, skippedLockedSceneIds };
  }

  const nextUnlocked: DirectorScene[] = [];
  const usedIds = new Set<string>(lockedIds);
  let seq = 1;

  for (const incoming of incomingScenes) {
    const script = (incoming.script || "").trim();
    if (!script) continue;

    const requestedId = incoming.scene_id?.trim() || "";
    if (requestedId && lockedIds.has(requestedId)) {
      skippedLockedSceneIds.push(requestedId);
      continue;
    }

    let targetId = requestedId;
    if (!targetId || usedIds.has(targetId)) {
      while (usedIds.has(`SC${String(seq).padStart(2, "0")}`)) {
        seq += 1;
      }
      targetId = `SC${String(seq).padStart(2, "0")}`;
      seq += 1;
    }
    usedIds.add(targetId);

    nextUnlocked.push({
      scene_id: targetId,
      title: incoming.title?.trim() || `场次 ${targetId}`,
      script,
      locked: false,
      needs_update: false,
    });

    if (prevUnlockedIds.has(targetId)) {
      updatedSceneIds.push(targetId);
    } else {
      addedSceneIds.push(targetId);
    }
  }

  // Strictly keep all locked scenes untouched and replace all unlocked scenes as a whole
  state.scenes = [...lockedScenes, ...nextUnlocked];

  return { updatedSceneIds, addedSceneIds, skippedLockedSceneIds };
}

export async function generateOutlineFromCoCreation(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  customSkill?: string | null,
): Promise<CoCreationSyncResult> {
  state.lastAgentError = null;
  const recentChat = state.coCreationMessages
    .map((m) => `${m.role === "user" ? "用户" : "导演"}：${m.content}`)
    .join("\n");

  if (isBYOKReady(aiConfig)) {
    try {
      const systemPrompt = buildAgentSystemPrompt(
        "co_creation_outline",
        state.genre_preset,
        buildLivingSpecContext(state),
        customSkill,
      );
      const raw = await callBYOKMessages(aiConfig, [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `当前项目：${state.title}\n当前简报：${state.creative_brief}\n共创对话：\n${recentChat || "(无)"}`,
        },
      ]);
      const parsed = extractJsonPayload<CoCreationSyncPayload>(raw);
      if (parsed.ok && parsed.data && typeof parsed.data === "object") {
        return syncCoCreationToSpecAndScenes(state, parsed.data);
      }
      state.lastAgentError = {
        role: "co_creation",
        scene_id: null,
        message: `大纲 JSON 解析失败（已保留模型原文，未覆盖现有剧本）：${parsed.ok ? "" : parsed.error}`,
        rawText: parsed.ok ? undefined : parsed.rawText,
      };
      return { updatedSceneIds: [], addedSceneIds: [], skippedLockedSceneIds: [] };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      state.lastAgentError = {
        role: "co_creation",
        scene_id: null,
        message: `BYOK 大纲生成失败：${errMsg}`,
      };
      return { updatedSceneIds: [], addedSceneIds: [], skippedLockedSceneIds: [] };
    }
  }

  state.lastAgentError = {
    role: "co_creation",
    scene_id: null,
    message: "请先点击右上角「配置 AI 模型」填入 API Key，再一键生成大纲。",
  };
  return { updatedSceneIds: [], addedSceneIds: [], skippedLockedSceneIds: [] };
}

export async function rewriteSingleScene(
  state: DirectorWorkspaceState,
  sceneId: string,
  instruction: string,
  aiConfig: DirectorAIConfig | null = null,
  customSkill?: string | null,
): Promise<boolean> {
  const scene = state.scenes.find((s) => s.scene_id === sceneId);
  if (!scene) {
    throw new Error(`Scene ${sceneId} not found`);
  }
  if (scene.locked) {
    state.lastAgentError = {
      role: "screenwriter",
      scene_id: sceneId,
      message: `场次 ${sceneId} 已锁定，请先解锁再执行定向改写。`,
    };
    return false;
  }

  const cleanedInstruction = instruction.trim();
  if (!cleanedInstruction) {
    return false;
  }

  state.lastAgentError = null;
  if (!isBYOKReady(aiConfig)) {
    state.lastAgentError = {
      role: "screenwriter",
      scene_id: sceneId,
      message: "请先点击右上角「配置 AI 模型」填入 API Key，再执行单场定向改写。",
    };
    return false;
  }

  captureSceneSnapshot(state, "screenwriter", scene);
  try {
    const systemPrompt = buildAgentSystemPrompt(
      "scene_rewrite",
      state.genre_preset,
      buildLivingSpecContext(state),
      customSkill,
    );
    const raw = await callBYOKMessages(aiConfig, [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `目标场次：${scene.scene_id} (${scene.title})\n当前剧本：\n${scene.script}\n\n用户定向修改意见：\n${cleanedInstruction}`,
      },
    ]);
    const parsed = extractJsonPayload<{ title?: string; script?: string }>(raw);
    if (parsed.ok && parsed.data?.script?.trim()) {
      if (parsed.data.title?.trim()) {
        scene.title = parsed.data.title.trim();
      }
      updateSceneScript(state, scene.scene_id, parsed.data.script.trim());
      pushLog(state, "screenwriter", scene.scene_id, "byok", `已按意见定向改写 ${scene.scene_id}`);
      return true;
    }
    state.lastAgentError = {
      role: "screenwriter",
      scene_id: sceneId,
      message: `单场改写 JSON 解析失败（已保留模型原文）：${parsed.ok ? "缺少 script 字段" : parsed.error}`,
      rawText: parsed.ok ? raw : parsed.rawText,
    };
    return false;
  } catch (err) {
    state.lastAgentError = {
      role: "screenwriter",
      scene_id: sceneId,
      message: `BYOK 单场改写失败：${err instanceof Error ? err.message : String(err)}`,
    };
    return false;
  }
}

export type LLMCallFn = (
  aiConfig: DirectorAIConfig,
  messages: Array<{ role: string; content: string }>,
) => Promise<string>;

export interface ExtractProjectAssetsResult {
  addedCount: number;
  skippedExistingCount: number;
  countsByType: { character: number; scene: number; prop: number };
}

export interface BatchStoryboardProgress {
  current: number;
  total: number;
  sceneId: string;
}

export interface BatchStoryboardResult {
  processedScenes: string[];
  skippedScenes: string[];
  failedScenes: string[];
  aborted: boolean;
  totalClipsGenerated: number;
}

export interface SyncEpisodeUnitsResult {
  unitCount: number;
  activeUnitId: string | null;
}

export interface ExpandProgressEvent {
  phase: "outline" | "expand";
  current: number;
  total: number;
  sceneId: string;
}

export interface ExpandUnitScriptResult {
  unitId: string;
  outlineCount: number;
  expandedSceneIds: string[];
  failedSceneIds: string[];
  aborted: boolean;
}

export async function syncCoCreationToEpisodeUnits(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    customSkill?: string | null;
    callLLM?: LLMCallFn;
  },
): Promise<SyncEpisodeUnitsResult> {
  state.lastAgentError = null;
  if (!isBYOKReady(aiConfig)) {
    state.lastAgentError = {
      role: "co_creation",
      scene_id: null,
      message: "请先点击右上角「配置 AI 模型」填入 API Key，再同步单元目录。",
    };
    return { unitCount: state.episode_units.length, activeUnitId: state.active_unit_id };
  }

  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const conversationText = state.coCreationMessages
    .map((m) => `${m.role === "user" ? "用户" : "导演"}：${m.content}`)
    .join("\n");

  const systemPrompt = buildAgentSystemPrompt(
    "episode_planner",
    state.genre_preset,
    buildLivingSpecContext(state),
    options?.customSkill,
  );
  const userPrompt = buildEpisodePlannerUserPrompt({
    title: state.title,
    genre_preset: state.genre_preset,
    creative_brief:
      state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
        ? `${state.creative_brief || ""}\n【全局画面风格铁律：${state.visual_style.name_zh}】${state.visual_style.prompt_zh || state.visual_style.prompt_en}`.trim()
        : state.creative_brief,
    conversationText,
  });

  try {
    const raw = await invokeLLM(aiConfig, [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);
    const parsed = extractJsonPayload<{
      title?: string;
      genre_preset?: GenrePreset;
      creative_brief?: string;
      episode_units?: Array<{
        unit_id?: string;
        title?: string;
        summary?: string;
        hook?: string;
      }>;
    }>(raw);

    if (!parsed.ok || !parsed.data || typeof parsed.data !== "object") {
      state.lastAgentError = {
        role: "co_creation",
        scene_id: null,
        message: `单元目录 JSON 解析失败（已保留模型原文）：${parsed.ok ? "缺少合法结构" : parsed.error}`,
        rawText: parsed.ok ? raw : parsed.rawText,
      };
      return { unitCount: state.episode_units.length, activeUnitId: state.active_unit_id };
    }

    if (parsed.data.title?.trim()) {
      state.title = parsed.data.title.trim();
    }
    if (
      parsed.data.genre_preset &&
      (GENRE_PRESETS as readonly string[]).includes(parsed.data.genre_preset)
    ) {
      state.genre_preset = parsed.data.genre_preset;
    }
    if (parsed.data.creative_brief?.trim()) {
      state.creative_brief = parsed.data.creative_brief.trim();
    }

    const rawUnits = Array.isArray(parsed.data.episode_units) ? parsed.data.episode_units : [];
    const nextUnits: EpisodeUnit[] = [];
    const usedIds = new Set<string>();
    rawUnits.forEach((u, idx) => {
      if (!u || typeof u !== "object") return;
      let uid = (u.unit_id || "").trim().replace(/[^A-Za-z0-9_-]+/g, "_");
      if (!uid || usedIds.has(uid)) {
        uid = `EP${String(idx + 1).padStart(2, "0")}`;
      }
      usedIds.add(uid);
      nextUnits.push({
        unit_id: uid,
        title: (u.title || `第 ${idx + 1} 集`).trim(),
        summary: (u.summary || "").trim(),
        ...(u.hook?.trim() ? { hook: u.hook.trim() } : {}),
      });
    });

    if (nextUnits.length > 0) {
      state.episode_units = nextUnits;
      state.active_unit_id = nextUnits[0].unit_id;
    }

    // Never touch state.scenes[] here!
    pushLog(
      state,
      "screenwriter",
      null,
      "byok",
      `已冻结唯一真相设定并同步 ${state.episode_units.length} 个剧集/单元（当前选中 ${state.active_unit_id || "单集"}）`,
    );
    return { unitCount: state.episode_units.length, activeUnitId: state.active_unit_id };
  } catch (err) {
    state.lastAgentError = {
      role: "co_creation",
      scene_id: null,
      message: `同步单元目录失败：${err instanceof Error ? err.message : String(err)}`,
    };
    return { unitCount: state.episode_units.length, activeUnitId: state.active_unit_id };
  }
}

export async function expandUnitToFullScript(
  state: DirectorWorkspaceState,
  unitId: string | null,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    customSkill?: string | null;
    onProgress?: (ev: ExpandProgressEvent) => void;
    shouldAbort?: () => boolean;
    callLLM?: LLMCallFn;
  },
): Promise<ExpandUnitScriptResult> {
  state.lastAgentError = null;
  const targetUnit =
    (unitId && state.episode_units.find((u) => u.unit_id === unitId)) ||
    (state.active_unit_id && state.episode_units.find((u) => u.unit_id === state.active_unit_id)) ||
    state.episode_units[0] || {
      unit_id: "EP01",
      title: state.title || "单集短片",
      summary: state.creative_brief || "根据创意简报展开本集剧情",
      hook: "",
    };

  if (state.episode_units.some((u) => u.unit_id === targetUnit.unit_id)) {
    state.active_unit_id = targetUnit.unit_id;
  }

  if (!isBYOKReady(aiConfig)) {
    state.lastAgentError = {
      role: "screenwriter",
      scene_id: null,
      message: "请先点击右上角「配置 AI 模型」填入 API Key，再展开本集完整剧本。",
    };
    return {
      unitId: targetUnit.unit_id,
      outlineCount: 0,
      expandedSceneIds: [],
      failedSceneIds: [],
      aborted: false,
    };
  }

  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const otherUnitsSummary = state.episode_units
    .filter((u) => u.unit_id !== targetUnit.unit_id)
    .map((u) => `- ${u.unit_id} ${u.title}：${u.summary}`)
    .join("\n");

  // Phase A: Beat Outline for this single unit only
  options?.onProgress?.({
    phase: "outline",
    current: 1,
    total: 1,
    sceneId: targetUnit.unit_id,
  });

  const beatSystem = buildAgentSystemPrompt(
    "unit_beat_planner",
    state.genre_preset,
    buildLivingSpecContext(state),
    options?.customSkill,
  );
  const beatUser = buildUnitBeatPlannerUserPrompt({
    title: state.title,
    genre_preset: state.genre_preset,
    creative_brief:
      state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
        ? `${state.creative_brief || ""}\n【全局画面风格铁律：${state.visual_style.name_zh}】${state.visual_style.prompt_zh || state.visual_style.prompt_en}`.trim()
        : state.creative_brief,
    target_duration_sec: state.target_duration_sec || 90,
    unit: targetUnit,
    otherUnitsSummary: otherUnitsSummary || undefined,
  });

  let beats: Array<{ scene_id?: string; title?: string; beat_goal?: string; handoff_to_next?: string }> = [];
  try {
    const rawOutline = await invokeLLM(aiConfig, [
      { role: "system", content: beatSystem },
      { role: "user", content: beatUser },
    ]);
    const parsed = extractJsonPayload<{
      beats?: Array<{ scene_id?: string; title?: string; beat_goal?: string; handoff_to_next?: string }>;
      scenes?: Array<{ scene_id?: string; title?: string; script?: string; beat_goal?: string; handoff_to_next?: string }>;
    }>(rawOutline);

    const rawList =
      parsed.ok && parsed.data && typeof parsed.data === "object"
        ? Array.isArray(parsed.data.beats)
          ? parsed.data.beats
          : Array.isArray(parsed.data.scenes)
            ? parsed.data.scenes.map((s) => ({
                scene_id: s.scene_id,
                title: s.title,
                beat_goal: s.beat_goal || s.script || "",
                handoff_to_next: s.handoff_to_next || "",
              }))
            : []
        : [];

    if (!parsed.ok || rawList.length === 0) {
      state.lastAgentError = {
        role: "screenwriter",
        scene_id: null,
        message: `本集骨架 JSON 解析失败（已保留模型原文）：${parsed.ok ? "缺少 beats 数组" : parsed.error}`,
        rawText: parsed.ok ? rawOutline : parsed.rawText,
      };
      return {
        unitId: targetUnit.unit_id,
        outlineCount: 0,
        expandedSceneIds: [],
        failedSceneIds: [],
        aborted: false,
      };
    }
    beats = rawList;
  } catch (err) {
    state.lastAgentError = {
      role: "screenwriter",
      scene_id: null,
      message: `本集骨架生成失败：${err instanceof Error ? err.message : String(err)}`,
    };
    return {
      unitId: targetUnit.unit_id,
      outlineCount: 0,
      expandedSceneIds: [],
      failedSceneIds: [],
      aborted: false,
    };
  }

  // Capture full undo snapshot BEFORE clearing ONLY this unit's unlocked stale scenes
  captureOutlineSnapshot(state);
  const preservedScenes = state.scenes.filter(
    (s) => s.locked || resolveItemUnitId(s, state) !== targetUnit.unit_id,
  );
  const usedIds = new Set(preservedScenes.map((s) => s.scene_id));
  const idPrefix = state.episode_units.length > 1 ? `${targetUnit.unit_id}_SC` : "SC";
  let seq = 1;

  const beatRecords: Array<{
    scene: DirectorScene;
    beat_goal: string;
    handoff_to_next: string;
  }> = [];

  for (const b of beats) {
    const requestedId = (b.scene_id || "").trim();
    let sid = requestedId;
    if (!sid || usedIds.has(sid)) {
      while (usedIds.has(`${idPrefix}${String(seq).padStart(2, "0")}`)) {
        seq += 1;
      }
      sid = `${idPrefix}${String(seq).padStart(2, "0")}`;
      seq += 1;
    }
    usedIds.add(sid);
    const goal = (b.beat_goal || "").trim() || `推进 ${targetUnit.unit_id} 核心冲突`;
    const sceneObj: DirectorScene = {
      scene_id: sid,
      unit_id: targetUnit.unit_id,
      title: (b.title || `场次 ${sid}`).trim(),
      script: `[骨架待扩写] ${goal}`,
      locked: false,
      needs_update: false,
    };
    beatRecords.push({
      scene: sceneObj,
      beat_goal: goal,
      handoff_to_next: (b.handoff_to_next || "").trim(),
    });
  }

  // Keep all locked scenes and all other episodes' scenes untouched; append new unit beats cleanly
  state.scenes = [...preservedScenes, ...beatRecords.map((r) => r.scene)];

  // Phase B: Serial scene-by-scene full script expansion
  const expandedSceneIds: string[] = [];
  const failedSceneIds: string[] = [];
  let aborted = false;

  for (let i = 0; i < beatRecords.length; i += 1) {
    if (options?.shouldAbort?.()) {
      aborted = true;
      break;
    }

    const rec = beatRecords[i];
    options?.onProgress?.({
      phase: "expand",
      current: i + 1,
      total: beatRecords.length,
      sceneId: rec.scene.scene_id,
    });

    // Get full text of the immediately preceding scene in state.scenes
    const posInAll = state.scenes.findIndex((s) => s.scene_id === rec.scene.scene_id);
    const prevSceneText = posInAll > 0 ? state.scenes[posInAll - 1].script : null;

    const expSystem = buildAgentSystemPrompt(
      "scene_expander",
      state.genre_preset,
      buildLivingSpecContext(state),
      options?.customSkill,
    );
    const expUser = buildSceneExpanderUserPrompt({
      creative_brief:
      state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
        ? `${state.creative_brief || ""}\n【全局画面风格铁律：${state.visual_style.name_zh}】${state.visual_style.prompt_zh || state.visual_style.prompt_en}`.trim()
        : state.creative_brief,
      unit: targetUnit,
      scene_id: rec.scene.scene_id,
      scene_title: rec.scene.title,
      beat_goal: rec.beat_goal,
      handoff_to_next: rec.handoff_to_next,
      sceneIndex: i,
      totalScenes: beatRecords.length,
      prev_scene_text: prevSceneText,
    });

    try {
      const rawScene = await invokeLLM(aiConfig, [
        { role: "system", content: expSystem },
        { role: "user", content: expUser },
      ]);
      const parsed = extractJsonPayload<{ title?: string; script?: string }>(rawScene);
      if (parsed.ok && parsed.data?.script?.trim()) {
        if (parsed.data.title?.trim()) {
          rec.scene.title = parsed.data.title.trim();
        }
        rec.scene.script = parsed.data.script.trim();
        expandedSceneIds.push(rec.scene.scene_id);
      } else {
        failedSceneIds.push(rec.scene.scene_id);
        state.lastAgentError = {
          role: "screenwriter",
          scene_id: rec.scene.scene_id,
          message: `场次 ${rec.scene.scene_id} 扩写 JSON 解析失败（已保留原文与已完成场次）：${parsed.ok ? "缺少 script 字段" : parsed.error}`,
          rawText: parsed.ok ? rawScene : parsed.rawText,
        };
      }
    } catch (err) {
      failedSceneIds.push(rec.scene.scene_id);
      state.lastAgentError = {
        role: "screenwriter",
        scene_id: rec.scene.scene_id,
        message: `场次 ${rec.scene.scene_id} 扩写失败（已保留已完成场次）：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  pushLog(
    state,
    "screenwriter",
    null,
    "byok",
    `${targetUnit.unit_id} 剧本展开${aborted ? "已中途停止" : "完成"}：定骨架 ${beatRecords.length} 场，成功扩写 ${expandedSceneIds.length} 场${failedSceneIds.length > 0 ? `（失败 ${failedSceneIds.join(", ")}）` : ""}`,
  );
  return {
    unitId: targetUnit.unit_id,
    outlineCount: beatRecords.length,
    expandedSceneIds,
    failedSceneIds,
    aborted,
  };
}

const PLACEHOLDER_ASSET_RE =
  /角色全身三视图定妆卡（左正面|大广角全场景建立镜头，展现|大广角纯空镜全场景建立镜头|独立影棚微距道具设定（纯色|Full-body character turnaround sheet for |Wide cinematic (?:empty architectural and landscape )?establishing vista of |Isolated studio macro (?:hero prop shot|shot of a single inanimate prop)/i;

function isPlaceholderAssetPrompt(asset: ManifestAsset): boolean {
  const p = (asset.prompt || "").trim();
  const zh = (asset.prompt_zh || "").trim();
  if (!p && !zh) return true;
  return PLACEHOLDER_ASSET_RE.test(p) || PLACEHOLDER_ASSET_RE.test(zh);
}

export async function extractAllProjectAssets(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    scope?: "active_unit" | "all";
    customSkill?: string | null;
    callLLM?: LLMCallFn;
  },
): Promise<ExtractProjectAssetsResult> {
  state.lastAgentError = null;
  const countsByType = { character: 0, scene: 0, prop: 0 };
  const scope = options?.scope ?? "all";
  const targetScenes =
    scope === "active_unit" ? getScenesForUnit(state, state.active_unit_id) : state.scenes;

  if (targetScenes.length === 0) {
    state.lastAgentError = {
      role: "asset_coordinator",
      scene_id: null,
      message:
        scope === "active_unit"
          ? "当前集暂无剧本场次，请先展开本集剧本再提取资产。"
          : "当前项目暂无剧本场次，请先完成剧本再提取全剧资产。",
    };
    return { addedCount: 0, skippedExistingCount: 0, countsByType };
  }

  if (!isBYOKReady(aiConfig)) {
    state.lastAgentError = {
      role: "asset_coordinator",
      scene_id: null,
      message: "请先点击右上角「配置 AI 模型」填入 API Key，再提取视觉资产。",
    };
    return { addedCount: 0, skippedExistingCount: 0, countsByType };
  }

  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const systemPrompt = buildAgentSystemPrompt(
    "project_asset_coordinator",
    state.genre_preset,
    buildLivingSpecContext(state),
    options?.customSkill,
  );
  // Only tell the LLM to skip already-rich assets; let 0-Token placeholder assets be enriched!
  const protectedExistingIds = state.assets
    .filter((a) => !isPlaceholderAssetPrompt(a))
    .map((a) => a.asset_id);

  const userPrompt = buildProjectAssetUserPrompt({
    title: state.title,
    genre_preset: state.genre_preset,
    hardware_tier: state.hardware_tier,
    creative_brief:
      state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
        ? `${state.creative_brief || ""}\n【全局画面风格铁律：${state.visual_style.name_zh}】${state.visual_style.prompt_zh || state.visual_style.prompt_en}`.trim()
        : state.creative_brief,
    scenes: targetScenes,
    existingAssetIds: protectedExistingIds,
  });

  try {
    const raw = await invokeLLM(aiConfig, [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);
    const parsed = extractJsonPayload<{ assets?: unknown[]; asset_id?: string }>(raw);
    const rawList: unknown[] =
      parsed.ok && parsed.data && typeof parsed.data === "object"
        ? Array.isArray(parsed.data.assets)
          ? parsed.data.assets
          : parsed.data.asset_id
            ? [parsed.data]
            : []
        : [];

    if (!parsed.ok || rawList.length === 0) {
      state.lastAgentError = {
        role: "asset_coordinator",
        scene_id: null,
        message: `全剧资产 JSON 解析失败（已保留模型原文）：${parsed.ok ? "未返回 assets 数组" : parsed.error}`,
        rawText: parsed.ok ? raw : parsed.rawText,
      };
      return { addedCount: 0, skippedExistingCount: 0, countsByType };
    }

    const existingById = new Map(state.assets.map((a) => [a.asset_id, a]));
    const existingByTypeName = new Map(
      state.assets.map((a) => [`${a.type}:${(a.name || "").trim().toLowerCase()}`, a]),
    );
    let addedCount = 0;
    let skippedExistingCount = 0;

    rawList.forEach((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return;
      const obj = item as Record<string, unknown>;
      const rawType = typeof obj.type === "string" ? obj.type.trim() : "prop";
      if (rawType === "voice") return;
      const assetType: AssetType =
        rawType === "character" || rawType === "scene" || rawType === "prop" ? rawType : "prop";

      const rawId = typeof obj.asset_id === "string" ? obj.asset_id.trim() : "";
      const cleanId = rawId.replace(/[^A-Za-z0-9_-]+/g, "_") || `${assetType}_${String(idx + 1).padStart(2, "0")}`;
      const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : cleanId;
      const tier: "hero" | "transient" = obj.tier === "transient" ? "transient" : "hero";
      const rawPrompt =
        typeof obj.prompt === "string" && obj.prompt.trim()
          ? obj.prompt.trim()
          : `Cinematic ${assetType} visual asset for ${name}, consistent lighting`;
      const turnaround = enforceCharacterTurnaroundPrompt(assetType, cleanId, rawPrompt);
      const prompt = applyVisualStyleToPrompt(turnaround, state.visual_style, assetType);
      const promptZh =
        typeof obj.prompt_zh === "string" && obj.prompt_zh.trim()
          ? obj.prompt_zh.trim()
          : undefined;

      const existingMatch =
        existingById.get(cleanId) || existingByTypeName.get(`${assetType}:${name.trim().toLowerCase()}`);

      if (existingMatch) {
        if (isPlaceholderAssetPrompt(existingMatch)) {
          // Enrich 0-Token placeholder in-place with full AI description!
          existingMatch.name = name;
          existingMatch.tier = tier;
          existingMatch.prompt = prompt;
          if (promptZh) existingMatch.prompt_zh = promptZh;
          existingMatch.prompt_zh_dirty = false;
          existingMatch.status = "pending";
          if (!Array.isArray(state.stale_asset_ids)) state.stale_asset_ids = [];
          if (!state.stale_asset_ids.includes(existingMatch.asset_id)) {
            state.stale_asset_ids.push(existingMatch.asset_id);
          }
          addedCount += 1;
          countsByType[assetType] += 1;
          return;
        }
        skippedExistingCount += 1;
        return;
      }

      const created: ManifestAsset = {
        asset_id: cleanId,
        name,
        type: assetType,
        tier,
        status: "pending",
        prompt,
        ...(promptZh ? { prompt_zh: promptZh } : {}),
        prompt_zh_dirty: false,
        output_rel_path: `01_assets/${cleanId}.png`,
        candidate_prefix: `01_assets/_candidates/${cleanId}`,
      };
      existingById.set(cleanId, created);
      existingByTypeName.set(`${assetType}:${name.trim().toLowerCase()}`, created);
      state.assets.push(created);
      addedCount += 1;
      countsByType[assetType] += 1;
    });

    pushLog(
      state,
      "asset_coordinator",
      null,
      "byok",
      `已从全剧 ${state.scenes.length} 场提取并合并 ${addedCount} 个核心资产（角色 ${countsByType.character} / 场景 ${countsByType.scene} / 道具 ${countsByType.prop}，保留已有 ${skippedExistingCount} 个）`,
    );
    return { addedCount, skippedExistingCount, countsByType };
  } catch (err) {
    state.lastAgentError = {
      role: "asset_coordinator",
      scene_id: null,
      message: `全剧资产提取请求失败：${err instanceof Error ? err.message : String(err)}`,
    };
    return { addedCount: 0, skippedExistingCount: 0, countsByType };
  }
}

export const extractProjectAssets = extractAllProjectAssets;

export async function generateAllProjectStoryboards(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    scope?: "active_unit" | "all";
    customSkill?: string | null;
    mode?: "missing_or_dirty" | "all";
    onProgress?: (ev: BatchStoryboardProgress) => void;
    shouldAbort?: () => boolean;
    callLLM?: LLMCallFn;
  },
): Promise<BatchStoryboardResult> {
  state.lastAgentError = null;
  const processedScenes: string[] = [];
  const skippedScenes: string[] = [];
  const failedScenes: string[] = [];
  let aborted = false;
  let totalClipsGenerated = 0;
  const scope = options?.scope ?? "all";
  const candidateScenes =
    scope === "active_unit" ? getScenesForUnit(state, state.active_unit_id) : state.scenes;

  if (candidateScenes.length === 0) {
    state.lastAgentError = {
      role: "storyboard_director",
      scene_id: null,
      message:
        scope === "active_unit"
          ? "当前集暂无剧本场次，请先展开本集剧本再拆解分镜。"
          : "当前项目暂无剧本场次，请先完成剧本再拆解分镜。",
    };
    return { processedScenes, skippedScenes, failedScenes, aborted, totalClipsGenerated };
  }

  if (!isBYOKReady(aiConfig)) {
    state.lastAgentError = {
      role: "storyboard_director",
      scene_id: null,
      message: "请先点击右上角「配置 AI 模型」填入 API Key，再一键拆解分镜。",
    };
    return { processedScenes, skippedScenes, failedScenes, aborted, totalClipsGenerated };
  }

  const mode = options?.mode ?? "missing_or_dirty";
  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const visualAssets = state.assets.filter((a) => a.type !== "voice");
  const validVisualIds = new Set(visualAssets.map((a) => a.asset_id));

  const targetScenes: Array<{ scene: DirectorScene; sceneIndex: number }> = [];
  candidateScenes.forEach((scene, idx) => {
    const hasClips = state.clips.some((c) => c.scene_id === scene.scene_id);
    if (mode === "missing_or_dirty" && hasClips && !scene.needs_update) {
      skippedScenes.push(scene.scene_id);
    } else {
      targetScenes.push({ scene, sceneIndex: idx });
    }
  });

  const total = targetScenes.length;
  for (let i = 0; i < targetScenes.length; i += 1) {
    if (options?.shouldAbort?.()) {
      aborted = true;
      break;
    }

    const { scene, sceneIndex } = targetScenes[i];
    options?.onProgress?.({ current: i + 1, total, sceneId: scene.scene_id });

    const systemPrompt = buildAgentSystemPrompt(
      "storyboard_director",
      state.genre_preset,
      buildLivingSpecContext(state),
      options?.customSkill,
    );
    // Compute cross-scene continuity summary from previous scene's last clip
    let prevClipTail: string | null = null;
    if (sceneIndex > 0) {
      const prevSceneId = candidateScenes[sceneIndex - 1]?.scene_id;
      const prevSceneClips = state.clips.filter((c) => c.scene_id === prevSceneId);
      const lastPrevClip = prevSceneClips[prevSceneClips.length - 1];
      if (lastPrevClip) {
        prevClipTail = `[${lastPrevClip.clip_id} | ${lastPrevClip.track} | ${lastPrevClip.frames}f] ${lastPrevClip.prompt}`;
      }
    }

    const userPrompt = buildSceneStoryboardUserPrompt({
      genre_preset: state.genre_preset,
      hardware_tier: state.hardware_tier,
      creative_brief:
      state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
        ? `${state.creative_brief || ""}\n【全局画面风格铁律：${state.visual_style.name_zh}】${state.visual_style.prompt_zh || state.visual_style.prompt_en}`.trim()
        : state.creative_brief,
      scene,
      sceneIndex,
      totalScenes: state.scenes.length,
      visualAssets,
      target_duration_sec: state.target_duration_sec || 90,
      prev_clip_tail: prevClipTail,
    });

    try {
      const raw = await invokeLLM(aiConfig, [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ]);
      const parsed = extractJsonPayload<{ clips?: unknown[] }>(raw);
      if (!parsed.ok || !Array.isArray(parsed.data?.clips) || parsed.data.clips.length === 0) {
        failedScenes.push(scene.scene_id);
        state.lastAgentError = {
          role: "storyboard_director",
          scene_id: scene.scene_id,
          message: `场次 ${scene.scene_id} 分镜 JSON 解析失败（已保留模型原文并保留已完成场次）：${parsed.ok ? "缺少 clips 数组" : parsed.error}`,
          rawText: parsed.ok ? raw : parsed.rawText,
        };
        continue;
      }

      const normalized = normalizeClipsFromAgent(
        parsed.data.clips,
        state.hardware_tier,
        validVisualIds,
      );
      if (normalized.clips.length === 0) {
        failedScenes.push(scene.scene_id);
        continue;
      }

      // Ensure clip IDs do not collide with clips from other scenes
      const otherSceneClips = state.clips.filter((c) => c.scene_id !== scene.scene_id);
      const usedClipIds = new Set(otherSceneClips.map((c) => c.clip_id));
      const sceneUnitId = resolveItemUnitId(scene, state);
      const shotPrefix =
        state.episode_units.length > 1
          ? `${sceneUnitId}_SH${String((sceneIndex + 1) * 10).padStart(3, "0")}`
          : `SH${String((sceneIndex + 1) * 10).padStart(3, "0")}`;

      const newSceneClips: DirectorClip[] = normalized.clips.map((c, cIdx) => {
        let cid = c.clip_id;
        if (!cid || usedClipIds.has(cid)) {
          let sub = cIdx + 1;
          while (usedClipIds.has(`${shotPrefix}_C${String(sub).padStart(2, "0")}`)) {
            sub += 1;
          }
          cid = `${shotPrefix}_C${String(sub).padStart(2, "0")}`;
        }
        usedClipIds.add(cid);
        return {
          ...c,
          clip_id: cid,
          chain_from_prev: false,
          voice_ref_asset_id: null,
          previz_rel_path: `03_previz/${cid}.mp4`,
          final_rel_path: `04_final_shots/${cid}.mp4`,
          scene_id: scene.scene_id,
          unit_id: sceneUnitId,
          needs_update: false,
          prompt_zh_dirty: false,
        };
      });

      // Keep clips ordered by state.scenes sequence
      const clipsByScene = new Map<string, DirectorClip[]>();
      for (const existing of otherSceneClips) {
        const arr = clipsByScene.get(existing.scene_id) ?? [];
        arr.push(existing);
        clipsByScene.set(existing.scene_id, arr);
      }
      clipsByScene.set(scene.scene_id, newSceneClips);

      const orderedClips: DirectorClip[] = [];
      for (const s of state.scenes) {
        const list = clipsByScene.get(s.scene_id);
        if (list) orderedClips.push(...list);
      }
      state.clips = orderedClips;
      scene.needs_update = false;
      processedScenes.push(scene.scene_id);
      totalClipsGenerated += newSceneClips.length;
    } catch (err) {
      failedScenes.push(scene.scene_id);
      state.lastAgentError = {
        role: "storyboard_director",
        scene_id: scene.scene_id,
        message: `场次 ${scene.scene_id} 拆镜请求失败（已保留已完成场次）：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  pushLog(
    state,
    "storyboard_director",
    null,
    "byok",
    `全剧拆镜${aborted ? "已中途停止" : "完成"}：处理 ${processedScenes.length} 场、跳过 ${skippedScenes.length} 场、共生成 ${totalClipsGenerated} 条镜头${failedScenes.length > 0 ? `（失败 ${failedScenes.join(", ")}）` : ""}`,
  );
  return { processedScenes, skippedScenes, failedScenes, aborted, totalClipsGenerated };
}

export async function runAgentForScene(
  state: DirectorWorkspaceState,
  role: DirectorAgentRole,
  sceneId: string,
  aiConfig: DirectorAIConfig | null = null,
  customSkill?: string | null,
): Promise<DirectorAgentLog> {
  const scene = state.scenes.find((s) => s.scene_id === sceneId);
  if (!scene && role !== "qa_reviewer") {
    throw new Error(`Scene ${sceneId} not found`);
  }

  state.lastAgentError = null;
  let engine: "mock" | "byok" = "mock";
  const livingSpec = buildLivingSpecContext(state);

  if (role === "screenwriter" && scene) {
    captureSceneSnapshot(state, role, scene);
    let refined = `${scene.script.replace(/（已润色.*）$/, "")}（已润色：强化 ${state.genre_preset} 节奏与光影细节）`;
    if (isBYOKReady(aiConfig)) {
      try {
        const raw = await callBYOKMessages(aiConfig, [
          {
            role: "system",
            content: buildAgentSystemPrompt("screenwriter", state.genre_preset, livingSpec, customSkill),
          },
          {
            role: "user",
            content: `体裁：${state.genre_preset}\n创意简报：${state.creative_brief}\n当前场次(${scene.scene_id})：${scene.script}`,
          },
        ]);
        const parsed = extractJsonPayload<{ title?: string; script?: string }>(raw);
        if (parsed.ok && parsed.data?.script?.trim()) {
          refined = parsed.data.script.trim();
          if (parsed.data.title?.trim()) {
            scene.title = parsed.data.title.trim();
          }
          engine = "byok";
        } else {
          state.lastAgentError = {
            role,
            scene_id: scene.scene_id,
            message: `编剧输出 JSON 解析失败（已保留模型原文）：${parsed.ok ? "缺少 script 字段" : parsed.error}`,
            rawText: parsed.ok ? raw : parsed.rawText,
          };
          return state.agent_logs[0] || { role, scene_id: scene.scene_id, engine: "byok", summary: "解析失败", timestamp: nowTime() };
        }
      } catch (err) {
        state.lastAgentError = {
          role,
          scene_id: scene.scene_id,
          message: `BYOK 编剧请求失败：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }
    updateSceneScript(state, scene.scene_id, refined);
    pushLog(state, role, scene.scene_id, engine, `已润色 ${scene.scene_id} 剧本`);
    return state.agent_logs[0];
  }

  if (role === "asset_coordinator" && scene) {
    let transientId = `prop_${scene.scene_id.toLowerCase()}_detail`;
    let assetName = `${scene.scene_id} 场景道具`;
    let assetType: AssetType = "prop";
    let assetTier: "hero" | "transient" = "transient";
    let assetPrompt = `Cinematic detail prop for ${scene.scene_id}, matching ${state.genre_preset} style`;

    if (isBYOKReady(aiConfig)) {
      try {
        const raw = await callBYOKMessages(aiConfig, [
          {
            role: "system",
            content: buildAgentSystemPrompt("asset_coordinator", state.genre_preset, livingSpec, customSkill),
          },
          { role: "user", content: `场次(${scene.scene_id})剧本：${scene.script}` },
        ]);
        const parsed = extractJsonPayload<{
          asset_id?: string;
          name?: string;
          type?: string;
          tier?: string;
          prompt?: string;
        }>(raw);
        if (parsed.ok && parsed.data?.prompt?.trim()) {
          if (parsed.data.asset_id?.trim()) {
            transientId = parsed.data.asset_id.trim().replace(/[^A-Za-z0-9_-]+/g, "_");
          }
          if (parsed.data.name?.trim()) assetName = parsed.data.name.trim();
          if (
            parsed.data.type &&
            (ASSET_TYPES as readonly string[]).includes(parsed.data.type) &&
            parsed.data.type !== "voice"
          ) {
            assetType = parsed.data.type as AssetType;
          }
          if (parsed.data.tier === "hero" || parsed.data.tier === "transient") {
            assetTier = parsed.data.tier;
          }
          assetPrompt = parsed.data.prompt.trim();
          engine = "byok";
        } else {
          state.lastAgentError = {
            role,
            scene_id: scene.scene_id,
            message: `资产统筹 JSON 解析失败（已保留模型原文）：${parsed.ok ? "缺少 prompt" : parsed.error}`,
            rawText: parsed.ok ? raw : parsed.rawText,
          };
        }
      } catch (err) {
        state.lastAgentError = {
          role,
          scene_id: scene.scene_id,
          message: `BYOK 资产统筹失败，已回退离线演示：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    const exists = state.assets.some((a) => a.asset_id === transientId);
    if (!exists) {
      state.assets.push({
        asset_id: transientId,
        name: assetName,
        type: assetType,
        tier: assetTier,
        status: "pending",
        prompt: assetPrompt,
        output_rel_path: `01_assets/${transientId}.png`,
        candidate_prefix: `01_assets/_candidates/${transientId}`,
      });
      pushLog(state, role, scene.scene_id, engine, `为 ${scene.scene_id} 补充资产 ${transientId}`);
    } else {
      pushLog(state, role, scene.scene_id, engine, `${scene.scene_id} 关联资产已完备`);
    }
    return state.agent_logs[0];
  }

  if (role === "storyboard_director" && scene) {
    captureSceneSnapshot(state, role, scene);
    const preset = TIER_DEFAULT_RESOLUTION[state.hardware_tier];
    const visualAssets = state.assets.filter((a) => a.type !== "voice");
    const validVisualIds = new Set(visualAssets.map((a) => a.asset_id));
    const voiceAsset = state.assets.find((a) => a.type === "voice");
    const existingSceneClips = state.clips.filter((c) => c.scene_id === scene.scene_id);

    let aiCompiledClips: ManifestClip[] | null = null;
    let normWarnings: string[] = [];

    if (isBYOKReady(aiConfig)) {
      try {
        const raw = await callBYOKMessages(aiConfig, [
          {
            role: "system",
            content: buildAgentSystemPrompt("storyboard_director", state.genre_preset, livingSpec, customSkill),
          },
          {
            role: "user",
            content: `硬件档位：${state.hardware_tier}\n可用视觉资产 ID：${[...validVisualIds].join(", ") || "无"}\n场次(${scene.scene_id})剧本：${scene.script}`,
          },
        ]);
        const parsed = extractJsonPayload<{ clips?: unknown[] }>(raw);
        if (parsed.ok && Array.isArray(parsed.data?.clips) && parsed.data.clips.length > 0) {
          const normalized = normalizeClipsFromAgent(
            parsed.data.clips,
            state.hardware_tier,
            validVisualIds,
          );
          if (normalized.clips.length > 0) {
            aiCompiledClips = normalized.clips;
            normWarnings = normalized.warnings;
            engine = "byok";
          }
        } else {
          state.lastAgentError = {
            role,
            scene_id: scene.scene_id,
            message: `分镜 JSON 解析失败（已保留模型原文）：${parsed.ok ? "缺少 clips 数组" : parsed.error}`,
            rawText: parsed.ok ? raw : parsed.rawText,
          };
        }
      } catch (err) {
        state.lastAgentError = {
          role,
          scene_id: scene.scene_id,
          message: `BYOK 分镜编译失败，已回退离线演示：${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    if (aiCompiledClips) {
      const otherClips = state.clips.filter((c) => c.scene_id !== scene.scene_id);
      const mapped: DirectorClip[] = aiCompiledClips.map((c) => ({
        ...c,
        scene_id: scene.scene_id,
        needs_update: false,
      }));
      state.clips = [...otherClips, ...mapped];
    } else if (existingSceneClips.length > 0) {
      const fallbackPrompt = `Single-shot cinematic visual for ${scene.scene_id}: ${scene.script}`;
      for (const clip of existingSceneClips) {
        clip.prompt = fallbackPrompt;
        clip.chain_from_prev = false;
        clip.needs_update = false;
      }
    } else {
      const idx = state.clips.length + 1;
      const clipId = `SH${String(idx * 10).padStart(3, "0")}_C01`;
      const maxRefs = REF2VA_MAX_REFS[state.hardware_tier];
      const refIds = visualAssets.slice(0, Math.min(2, maxRefs)).map((a) => a.asset_id);
      const useRef2VA = refIds.length > 0;
      const accel: AccelPreset = useRef2VA ? "accel_balanced" : "pdd_8step";

      state.clips.push({
        scene_id: scene.scene_id,
        needs_update: false,
        clip_id: clipId,
        track: useRef2VA ? "Ref2VA" : "FL2VA",
        chain_from_prev: false,
        width: preset.width,
        height: preset.height,
        frames: preset.frames,
        accel_preset: accel,
        sampler: "euler",
        steps: accel === "pdd_8step" ? 8 : 20,
        residual_forecast: false,
        ref_asset_ids: useRef2VA ? refIds : [],
        voice_ref_asset_id: useRef2VA && voiceAsset ? voiceAsset.asset_id : null,
        first_frame_rel_path: !useRef2VA && visualAssets[0] ? visualAssets[0].output_rel_path : null,
        last_frame_rel_path: null,
        previz_rel_path: `03_previz/${clipId}.mp4`,
        final_rel_path: `04_final_shots/${clipId}.mp4`,
        prompt: `Single-shot cinematic visual for ${scene.scene_id}: ${scene.script}`,
      });
    }

    scene.needs_update = false;
    const warnSuffix = normWarnings.length > 0 ? `（自动吸附修正 ${normWarnings.length} 项）` : "";
    pushLog(state, role, scene.scene_id, engine, `已重编 ${scene.scene_id} 单镜分镜并清除脏标记${warnSuffix}`);
    return state.agent_logs[0];
  }

  // qa_reviewer
  const manifest = toProjectManifest(state);
  const result = lintManifest(manifest);
  let summary = result.valid
    ? `质检通过：0 错误，${result.warnings.length} 条黄色预警`
    : `质检发现 ${result.errors.length} 个错误，${result.warnings.length} 条预警`;

  if (isBYOKReady(aiConfig)) {
    try {
      const raw = await callBYOKMessages(aiConfig, [
        {
          role: "system",
          content: buildAgentSystemPrompt("qa_reviewer", state.genre_preset, livingSpec, customSkill),
        },
        {
          role: "user",
          content: `项目：${manifest.project_id} (${manifest.genre_preset} / ${manifest.hardware_tier})\n资产数：${manifest.assets.length}，镜头数：${manifest.clips.length}\nLinter 错误：${result.errors.map((e) => e.message).join("; ") || "无"}\nLinter 预警：${result.warnings.map((w) => w.message).join("; ") || "无"}`,
        },
      ]);
      const parsed = extractJsonPayload<{ summary?: string }>(raw);
      if (parsed.ok && parsed.data?.summary?.trim()) {
        summary = `${summary} · AI 建议：${parsed.data.summary.trim()}`;
        engine = "byok";
      }
    } catch (err) {
      state.lastAgentError = {
        role: "qa_reviewer",
        scene_id: sceneId || null,
        message: `BYOK 质检请求失败，已输出本地 Linter 结论：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  pushLog(state, "qa_reviewer", sceneId || null, engine, summary);
  return state.agent_logs[0];
}

export interface SyncSingleZhToEnResult {
  ok: boolean;
  itemType: "asset" | "clip";
  itemId: string;
  prompt?: string;
  error?: string;
}

export interface BatchZhToEnProgress {
  current: number;
  total: number;
  itemType: "asset" | "clip";
  itemId: string;
}

export interface BatchZhToEnResult {
  syncedCount: number;
  failedIds: string[];
  aborted: boolean;
}

export async function syncSingleItemZhToEn(
  state: DirectorWorkspaceState,
  itemType: "asset" | "clip",
  itemId: string,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    customSkill?: string | null;
    callLLM?: LLMCallFn;
  },
): Promise<SyncSingleZhToEnResult> {
  state.lastAgentError = null;
  const asset = itemType === "asset" ? state.assets.find((a) => a.asset_id === itemId) : undefined;
  const clip = itemType === "clip" ? state.clips.find((c) => c.clip_id === itemId) : undefined;
  const target = asset || clip;

  if (!target) {
    return { ok: false, itemType, itemId, error: `未找到目标 ${itemType}: ${itemId}` };
  }

  const promptZh = (target.prompt_zh || "").trim();
  if (!promptZh) {
    return { ok: false, itemType, itemId, error: "中文画面描述为空，请先填写中文内容" };
  }

  if (!isBYOKReady(aiConfig)) {
    const msg = "请先点击右上角「配置 AI 模型」填入 API Key，再将中文描述同步编译为英文自然段。";
    state.lastAgentError = {
      role: itemType === "asset" ? "asset_coordinator" : "storyboard_director",
      scene_id: clip?.scene_id ?? null,
      message: msg,
    };
    return { ok: false, itemType, itemId, error: msg };
  }

  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const livingSpec = buildLivingSpecContext(state);
  const systemPrompt = buildAgentSystemPrompt(
    "prompt_translator",
    state.genre_preset,
    livingSpec,
    options?.customSkill,
  );
  const displayName = asset ? asset.name || asset.asset_id : clip!.clip_id;
  const userPrompt = buildZhToEnCompilerUserPrompt({
    itemType,
    assetType: asset?.type,
    name: displayName,
    promptZh,
    livingSpec,
  });

  try {
    const raw = await invokeLLM(aiConfig, [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);
    const parsed = extractJsonPayload<{ prompt?: string }>(raw);
    const compiled = parsed.ok && typeof parsed.data?.prompt === "string" ? parsed.data.prompt.trim() : "";
    if (!compiled) {
      const msg = `中文同步转英文解析失败（已保留原文）：${parsed.ok ? "缺少 prompt 字段" : parsed.error}`;
      state.lastAgentError = {
        role: itemType === "asset" ? "asset_coordinator" : "storyboard_director",
        scene_id: clip?.scene_id ?? null,
        message: msg,
        rawText: parsed.ok ? raw : parsed.rawText,
      };
      return { ok: false, itemType, itemId, error: msg };
    }

    target.prompt = asset
      ? enforceCharacterTurnaroundPrompt(asset.type, asset.asset_id, compiled)
      : compiled;
    target.prompt_zh_dirty = false;
    pushLog(
      state,
      itemType === "asset" ? "asset_coordinator" : "storyboard_director",
      clip?.scene_id ?? null,
      "byok",
      `已将${itemType === "asset" ? "资产" : "分镜"} ${displayName} 同步编译为英文自然段`,
    );
    return { ok: true, itemType, itemId, prompt: compiled };
  } catch (err) {
    const msg = `中文同步转英文请求失败：${err instanceof Error ? err.message : String(err)}`;
    state.lastAgentError = {
      role: itemType === "asset" ? "asset_coordinator" : "storyboard_director",
      scene_id: clip?.scene_id ?? null,
      message: msg,
    };
    return { ok: false, itemType, itemId, error: msg };
  }
}

export async function batchSyncDirtyZhToEn(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    itemType?: "asset" | "clip" | "all";
    scope?: "active_unit" | "all";
    customSkill?: string | null;
    onProgress?: (ev: BatchZhToEnProgress) => void;
    shouldAbort?: () => boolean;
    callLLM?: LLMCallFn;
  },
): Promise<BatchZhToEnResult> {
  const filterType = options?.itemType ?? "all";
  const scope = options?.scope ?? "all";
  const queue: Array<{ itemType: "asset" | "clip"; itemId: string }> = [];

  if (filterType === "all" || filterType === "asset") {
    for (const a of state.assets) {
      if (a.prompt_zh_dirty && a.prompt_zh?.trim()) {
        queue.push({ itemType: "asset", itemId: a.asset_id });
      }
    }
  }
  if (filterType === "all" || filterType === "clip") {
    const candidateClips =
      scope === "active_unit" ? getClipsForUnit(state, state.active_unit_id) : state.clips;
    for (const c of candidateClips) {
      if (c.prompt_zh_dirty && c.prompt_zh?.trim()) {
        queue.push({ itemType: "clip", itemId: c.clip_id });
      }
    }
  }

  let syncedCount = 0;
  const failedIds: string[] = [];
  let aborted = false;

  for (let i = 0; i < queue.length; i += 1) {
    if (options?.shouldAbort?.()) {
      aborted = true;
      break;
    }
    const item = queue[i];
    options?.onProgress?.({
      current: i + 1,
      total: queue.length,
      itemType: item.itemType,
      itemId: item.itemId,
    });
    const res = await syncSingleItemZhToEn(state, item.itemType, item.itemId, aiConfig, {
      customSkill: options?.customSkill,
      callLLM: options?.callLLM,
    });
    if (res.ok) {
      syncedCount += 1;
    } else {
      failedIds.push(item.itemId);
    }
  }

  return { syncedCount, failedIds, aborted };
}

export async function syncSingleItemEnToZh(
  state: DirectorWorkspaceState,
  itemType: "asset" | "clip",
  itemId: string,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    customSkill?: string | null;
    callLLM?: LLMCallFn;
  },
): Promise<SyncSingleZhToEnResult> {
  state.lastAgentError = null;
  const asset = itemType === "asset" ? state.assets.find((a) => a.asset_id === itemId) : undefined;
  const clip = itemType === "clip" ? state.clips.find((c) => c.clip_id === itemId) : undefined;
  const target = asset || clip;

  if (!target) {
    return { ok: false, itemType, itemId, error: `未找到目标 ${itemType}: ${itemId}` };
  }

  const promptEn = (target.prompt || "").trim();
  if (!promptEn) {
    return { ok: false, itemType, itemId, error: "英文提示词为空，无法翻译为中文" };
  }

  if (!isBYOKReady(aiConfig)) {
    const msg = "请先点击右上角「配置 AI 模型」填入 API Key，再将英文提示词翻译为中文。";
    state.lastAgentError = {
      role: itemType === "asset" ? "asset_coordinator" : "storyboard_director",
      scene_id: clip?.scene_id ?? null,
      message: msg,
    };
    return { ok: false, itemType, itemId, error: msg };
  }

  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const displayName = asset ? asset.name || asset.asset_id : clip!.clip_id;
  const userPrompt = buildEnToZhTranslatorUserPrompt({
    itemType,
    assetType: asset?.type,
    name: displayName,
    promptEn,
  });

  try {
    const raw = await invokeLLM(aiConfig, [
      {
        role: "system",
        content:
          "你是专业影视分镜与美术双语翻译助手。请将用户提供的英文提示词精准翻译为自然易改的中文描述，仅输出严格 JSON：{\"prompt_zh\":\"...\"}。",
      },
      { role: "user", content: userPrompt },
    ]);
    const parsed = extractJsonPayload<{ prompt_zh?: string }>(raw);
    const zh =
      parsed.ok && typeof parsed.data?.prompt_zh === "string"
        ? parsed.data.prompt_zh.trim()
        : "";
    if (!zh) {
      const msg = `英文译中解析失败：${parsed.ok ? "缺少 prompt_zh 字段" : parsed.error}`;
      state.lastAgentError = {
        role: itemType === "asset" ? "asset_coordinator" : "storyboard_director",
        scene_id: clip?.scene_id ?? null,
        message: msg,
        rawText: parsed.ok ? raw : parsed.rawText,
      };
      return { ok: false, itemType, itemId, error: msg };
    }

    target.prompt_zh = zh;
    target.prompt_zh_dirty = false;
    pushLog(
      state,
      itemType === "asset" ? "asset_coordinator" : "storyboard_director",
      clip?.scene_id ?? null,
      "byok",
      `已为${itemType === "asset" ? "资产" : "分镜"} ${displayName} 补齐中文画面描述`,
    );
    return { ok: true, itemType, itemId, prompt: zh };
  } catch (err) {
    const msg = `英文译中请求失败：${err instanceof Error ? err.message : String(err)}`;
    state.lastAgentError = {
      role: itemType === "asset" ? "asset_coordinator" : "storyboard_director",
      scene_id: clip?.scene_id ?? null,
      message: msg,
    };
    return { ok: false, itemType, itemId, error: msg };
  }
}

export async function batchBackfillMissingZh(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: {
    itemType?: "asset" | "clip" | "all";
    scope?: "active_unit" | "all";
    customSkill?: string | null;
    onProgress?: (ev: BatchZhToEnProgress) => void;
    shouldAbort?: () => boolean;
    callLLM?: LLMCallFn;
  },
): Promise<BatchZhToEnResult> {
  const filterType = options?.itemType ?? "all";
  const scope = options?.scope ?? "all";
  const queue: Array<{ itemType: "asset" | "clip"; itemId: string }> = [];

  if (filterType === "all" || filterType === "asset") {
    for (const a of state.assets) {
      if (!a.prompt_zh?.trim() && a.prompt?.trim()) {
        queue.push({ itemType: "asset", itemId: a.asset_id });
      }
    }
  }
  if (filterType === "all" || filterType === "clip") {
    const candidateClips =
      scope === "active_unit" ? getClipsForUnit(state, state.active_unit_id) : state.clips;
    for (const c of candidateClips) {
      if (!c.prompt_zh?.trim() && c.prompt?.trim()) {
        queue.push({ itemType: "clip", itemId: c.clip_id });
      }
    }
  }

  let syncedCount = 0;
  const failedIds: string[] = [];
  let aborted = false;

  for (let i = 0; i < queue.length; i += 1) {
    if (options?.shouldAbort?.()) {
      aborted = true;
      break;
    }
    const item = queue[i];
    options?.onProgress?.({
      current: i + 1,
      total: queue.length,
      itemType: item.itemType,
      itemId: item.itemId,
    });
    const res = await syncSingleItemEnToZh(state, item.itemType, item.itemId, aiConfig, {
      customSkill: options?.customSkill,
      callLLM: options?.callLLM,
    });
    if (res.ok) {
      syncedCount += 1;
    } else {
      failedIds.push(item.itemId);
    }
  }

  return { syncedCount, failedIds, aborted };
}

export type VisionLLMCallFn = (
  cfg: DirectorAIConfig,
  messages: Array<{
    role: "system" | "user";
    content:
      | string
      | Array<
          | { type: "text"; text: string }
          | { type: "image_url"; image_url: { url: string } }
        >;
  }>,
) => Promise<string>;

async function callBYOKVisionMessages(
  cfg: DirectorAIConfig,
  messages: Array<{
    role: "system" | "user";
    content:
      | string
      | Array<
          | { type: "text"; text: string }
          | { type: "image_url"; image_url: { url: string } }
        >;
  }>,
): Promise<string> {
  const endpoint = `${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey.trim()) {
    headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  }
  const resp = await axios.post(
    endpoint,
    {
      model: cfg.model,
      temperature: 0.4,
      messages,
    },
    { headers, timeout: 120000 },
  );
  const content = resp?.data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("多模态视觉模型返回为空");
  }
  return content.trim();
}

export async function translateVisualStyleZhToEn(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: { callLLM?: LLMCallFn },
): Promise<{ ok: boolean; prompt_en?: string; error?: string }> {
  const style = state.visual_style;
  const zh = (style?.prompt_zh || "").trim();
  if (!style || !zh) {
    return { ok: false, error: "请先填写中文风格设定" };
  }
  if (!isBYOKReady(aiConfig)) {
    return { ok: false, error: "请先在右上角「配置 AI 模型」填入 API Key" };
  }
  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  try {
    const raw = await invokeLLM(aiConfig, [
      {
        role: "system",
        content:
          "你是电影美术总监。请将用户的中文画风描述编译为一段高密度、适合 MiniMax-H3 生图与视频模型的英文画风锁词（严格聚焦艺术媒介、表面材质工艺、色彩体系与渲染光影质感；绝不包含具体山川、宫殿、建筑、天空等环境背景物体，也不包含具体角色或剧情，以免污染角色纯色棚拍定妆图），仅输出严格 JSON：{\"prompt_en\":\"...\"}。",
      },
      { role: "user", content: `中文画面风格设定：\n${zh}` },
    ]);
    const parsed = extractJsonPayload<{ prompt_en?: string; prompt?: string }>(raw);
    const en =
      parsed.ok && typeof (parsed.data?.prompt_en || parsed.data?.prompt) === "string"
        ? String(parsed.data?.prompt_en || parsed.data?.prompt).trim()
        : "";
    if (!en) {
      return { ok: false, error: "英文画风锁词解析失败" };
    }
    style.prompt_en = en;
    return { ok: true, prompt_en: en };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function expandVisualStyleWithAI(
  state: DirectorWorkspaceState,
  aiConfig: DirectorAIConfig | null = null,
  options?: { callLLM?: LLMCallFn },
): Promise<{ ok: boolean; prompt_zh?: string; prompt_en?: string; error?: string }> {
  const style = state.visual_style;
  const seedText = (style?.prompt_zh || style?.prompt_en || style?.name_zh || "").trim();
  if (!style || !seedText) {
    return { ok: false, error: "请先选择预设或在「中文风格设定」中填写基础画风想法" };
  }
  if (!isBYOKReady(aiConfig)) {
    return { ok: false, error: "请先在右上角「配置 AI 模型」填入 API Key" };
  }
  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  try {
    const raw = await invokeLLM(aiConfig, [
      {
        role: "system",
        content:
          '你是奥斯卡级电影美术总监。请将用户的简短画面风格想法扩写为电影级、可直接用于全片统一的视觉风格铁律（重点细化：艺术媒介与手工/物理材质、主辅色彩体系与高级配色比例、表面笔触/边缘工艺与光影渲染质感；严禁写入具体山川、宫殿、天空、室内外环境背景物体，也绝不包含具体人物或剧情，确保角色纯色三视图不被背景环境污染）。同时输出高质量中文审阅版与高密度英文模型锁词版，仅输出严格 JSON：{"prompt_zh":"...","prompt_en":"..."}。',
      },
      {
        role: "user",
        content: [
          `项目名称：${state.title || state.project_id}`,
          state.creative_brief ? `创意简报：${state.creative_brief}` : "",
          `当前风格想法（中文）：${style.prompt_zh || "(空)"}`,
          `当前英文锁词：${style.prompt_en || "(空)"}`,
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ]);
    const parsed = extractJsonPayload<{ prompt_zh?: string; prompt_en?: string; prompt?: string }>(raw);
    const nextZh = parsed.ok && typeof parsed.data?.prompt_zh === "string" ? parsed.data.prompt_zh.trim() : "";
    const nextEn =
      parsed.ok && typeof (parsed.data?.prompt_en || parsed.data?.prompt) === "string"
        ? String(parsed.data?.prompt_en || parsed.data?.prompt).trim()
        : "";
    if (!nextZh && !nextEn) {
      return { ok: false, error: "AI 扩写画风解析失败，请重试" };
    }
    if (nextZh) {
      style.prompt_zh = nextZh;
      if (style.preset_id === "custom") {
        style.name_zh = nextZh.slice(0, 12);
      }
    }
    if (nextEn) {
      style.prompt_en = nextEn;
    }
    pushLog(state, "asset_coordinator", null, "byok", "已用 AI 扩写全局画面风格细节（中英文同步更新）");
    return { ok: true, prompt_zh: style.prompt_zh, prompt_en: style.prompt_en };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function rewriteAssetPromptWithAI(
  state: DirectorWorkspaceState,
  assetId: string,
  mode: "expand" | "reimagine",
  userDirection: string,
  aiConfig: DirectorAIConfig | null = null,
  options?: { customSkill?: string | null; callLLM?: LLMCallFn },
): Promise<{ ok: boolean; prompt_zh?: string; prompt?: string; error?: string }> {
  state.lastAgentError = null;
  const asset = state.assets.find((a) => a.asset_id === assetId);
  if (!asset) {
    return { ok: false, error: `未找到资产 ${assetId}` };
  }
  if (!isBYOKReady(aiConfig)) {
    const msg = "请先在右上角「配置 AI 模型」填入 API Key";
    state.lastAgentError = { role: "asset_coordinator", scene_id: null, message: msg };
    return { ok: false, error: msg };
  }

  const invokeLLM = options?.callLLM ?? callBYOKMessages;
  const systemPrompt = buildAgentSystemPrompt(
    "asset_coordinator",
    state.genre_preset,
    buildLivingSpecContext(state),
    options?.customSkill,
  );
  const modeDesc =
    mode === "reimagine"
      ? "【换方向重写】在严格锁定当前全局画面风格与核心角色/主体身份的前提下，大胆重构造型轮廓、材质工艺、配色层次与光影构图，产出明显不同的视觉方案（用于打破抽卡同质化）。"
      : "【精细扩写】在保持当前主体设定与全局画风锁的前提下，大幅补充电影美术设定集级的微距材质、磨损纹理、色彩搭配、主辅光比与镜头质感细节。";

  const styleLine =
    state.visual_style?.enabled && (state.visual_style.prompt_zh || state.visual_style.prompt_en)
      ? `全局画面风格铁律（仅作用于主体材质、工艺、配色与光影质感）：${state.visual_style.name_zh} | ${state.visual_style.prompt_zh} | ${state.visual_style.prompt_en}`
      : "全局画面风格：未锁定";

  const backdropRule =
    asset.type === "character"
      ? "【纯色棚拍铁律】角色资产必须严格保持「纯中性浅灰无缝影棚背景（plain solid neutral light-gray studio backdrop）」与标准三视图/正面特写构图；全局画风只作用于角色本身的材质、工艺与光影，严禁在背景中描写任何前景/中景/远景、山峦、建筑、天空、房间或环境元素！若当前旧提示词里混入了背景环境描写，必须彻底删除并改回纯灰无缝背景。"
      : asset.type === "prop"
        ? "【纯色棚拍铁律】道具资产必须严格保持「纯色无缝影棚背景（发光/金箔/火焰类用纯黑无缝影棚背景，其余用纯中性浅灰无缝影棚背景）」，仅特写独立道具本体与材质工艺；全局画风只作用于道具本身的材质、边缘与光影，严禁在背景中描写任何前景/中景/远景、山峦、瓦当、建筑、天空、桌面或环境场景！若当前旧提示词里混入了背景环境描写，必须彻底删除并改回纯色无缝背景。"
        : "";

  const userPrompt = [
    `资产 ID：${asset.asset_id} | 名称：${asset.name || asset.asset_id} | 类型：${asset.type}`,
    styleLine,
    backdropRule,
    modeDesc,
    userDirection.trim() ? `导演补充方向：${userDirection.trim()}` : "",
    `当前中文描述：${asset.prompt_zh || "(空)"}`,
    `当前英文提示词：${asset.prompt || "(空)"}`,
    '请同时输出更新后的中文描述与完整流畅英文自然段，仅输出严格 JSON：{"prompt_zh":"...","prompt":"..."}。',
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const raw = await invokeLLM(aiConfig, [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);
    const parsed = extractJsonPayload<{ prompt_zh?: string; prompt?: string }>(raw);
    const nextEn = parsed.ok && typeof parsed.data?.prompt === "string" ? parsed.data.prompt.trim() : "";
    const nextZh =
      parsed.ok && typeof parsed.data?.prompt_zh === "string" ? parsed.data.prompt_zh.trim() : "";
    if (!nextEn && !nextZh) {
      const msg = `AI 重写资产解析失败：${parsed.ok ? "缺少 prompt 字段" : parsed.error}`;
      state.lastAgentError = {
        role: "asset_coordinator",
        scene_id: null,
        message: msg,
        rawText: parsed.ok ? raw : parsed.rawText,
      };
      return { ok: false, error: msg };
    }

    if (nextZh) {
      asset.prompt_zh = nextZh;
    }
    if (nextEn) {
      const turnaround = enforceCharacterTurnaroundPrompt(asset.type, asset.asset_id, nextEn);
      asset.prompt = applyVisualStyleToPrompt(turnaround, state.visual_style, asset.type);
    }
    asset.prompt_zh_dirty = false;
    pushLog(
      state,
      "asset_coordinator",
      null,
      "byok",
      `已对资产 ${asset.name || asset.asset_id} 执行 AI ${mode === "reimagine" ? "换方向重写" : "精细扩写"}`,
    );
    return { ok: true, prompt_zh: asset.prompt_zh, prompt: asset.prompt };
  } catch (err) {
    const msg = `AI 重写资产失败：${err instanceof Error ? err.message : String(err)}`;
    state.lastAgentError = { role: "asset_coordinator", scene_id: null, message: msg };
    return { ok: false, error: msg };
  }
}

export async function analyzeReferenceImageToPrompt(
  imageDataUrl: string,
  mode: "style" | "asset",
  context: {
    projectTitle?: string;
    assetName?: string;
    assetType?: string;
    currentStyle?: string;
  },
  aiConfig: DirectorAIConfig | null = null,
  options?: { callVisionLLM?: VisionLLMCallFn },
): Promise<{ ok: true; prompt_zh: string; prompt_en: string } | { ok: false; error: string }> {
  if (!imageDataUrl || !imageDataUrl.startsWith("data:image/")) {
    return { ok: false, error: "请上传有效的参考图片（PNG/JPG/WebP）" };
  }
  if (!isBYOKReady(aiConfig)) {
    return { ok: false, error: "请先在右上角「配置 AI 模型」填入支持视觉的多模态 API Key（如 Google Gemini / Qwen-VL）" };
  }

  const invokeVision = options?.callVisionLLM ?? callBYOKVisionMessages;
  const instruction =
    mode === "style"
      ? `请深度分析这张参考图的「整体美术风格、媒介工艺（如剪纸/偶动画/水彩/实拍）、色彩体系、光影质感与景深氛围」（不要描述具体人物剧情），提炼为可复用于全片《${context.projectTitle || "当前项目"}》的全局画面风格设定。仅输出严格 JSON：{"prompt_zh":"中文风格设定","prompt_en":"English visual style lock prompt"}。`
      : `请深度分析这张参考图的「造型轮廓、配色、材质工艺、服饰/器物细节与光影氛围」，为资产「${context.assetName || "主体"}」（type=${context.assetType || "prop"}）反推出精细的电影美术设定提示词${context.currentStyle ? `，并融合全局画风的主体材质与配色：${context.currentStyle}` : ""}。${context.assetType === "character" || context.assetType === "prop" ? "【纯色棚拍铁律】仅描述独立主体，背景必须强制为纯色无缝影棚背景（角色用纯中性浅灰，发光道具用纯黑），严禁把参考图中的背景环境、山峦、建筑或杂物写进提示词。" : ""}仅输出严格 JSON：{"prompt_zh":"中文资产描述","prompt_en":"Fluent cinematic English asset prompt"}。`;

  try {
    const raw = await invokeVision(aiConfig, [
      {
        role: "system",
        content:
          "你是顶级电影美术总监与视觉反推专家。请精准分析参考图的视觉语言并仅输出严格 JSON：{\"prompt_zh\":\"...\",\"prompt_en\":\"...\"}。",
      },
      {
        role: "user",
        content: [
          { type: "text", text: instruction },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ],
      },
    ]);
    const parsed = extractJsonPayload<{ prompt_zh?: string; prompt_en?: string; prompt?: string }>(raw);
    const zh = parsed.ok && typeof parsed.data?.prompt_zh === "string" ? parsed.data.prompt_zh.trim() : "";
    const en =
      parsed.ok && typeof (parsed.data?.prompt_en || parsed.data?.prompt) === "string"
        ? String(parsed.data?.prompt_en || parsed.data?.prompt).trim()
        : "";
    if (!zh && !en) {
      return { ok: false, error: "参考图反推 JSON 解析失败，请重试" };
    }
    return { ok: true, prompt_zh: zh || en, prompt_en: en || zh };
  } catch (err) {
    const rawErr = err instanceof Error ? err.message : String(err);
    const looksTextOnly = /400|422|image|vision|multimodal|unsupported/i.test(rawErr);
    return {
      ok: false,
      error: looksTextOnly
        ? `当前模型（${aiConfig.model}）不支持多模态识图（${rawErr}），请在右上角切换为支持视觉的模型（如 Google Gemini 2.5 Flash 或 Qwen-VL）后重试。`
        : `参考图反推请求失败：${rawErr}`,
    };
  }
}

export function toProjectManifest(state: DirectorWorkspaceState): ProjectManifest {
  return {
    schema_version: SCHEMA_VERSION,
    project_id: state.project_id,
    title: state.title,
    genre_preset: state.genre_preset,
    hardware_tier: state.hardware_tier,
    assets: state.assets.map((asset) => {
      const styledPrompt =
        asset.type === "voice" || !asset.prompt
          ? asset.prompt
          : applyVisualStyleToPrompt(asset.prompt, state.visual_style, asset.type);
      const clean: ManifestAsset = {
        asset_id: asset.asset_id,
        name: asset.name,
        type: asset.type,
        tier: asset.tier,
        status: asset.status,
        prompt: styledPrompt,
        output_rel_path: asset.output_rel_path,
      };
      if (asset.prompt_zh && asset.prompt_zh.trim()) {
        clean.prompt_zh = asset.prompt_zh.trim();
      }
      if (asset.candidate_prefix) {
        clean.candidate_prefix = asset.candidate_prefix;
      }
      return clean;
    }),
    clips: state.clips.map((clip) => {
      const clean: ManifestClip = {
        clip_id: clip.clip_id,
        track: clip.track,
        chain_from_prev: false,
        width: clip.width,
        height: clip.height,
        frames: clip.frames,
        accel_preset: clip.accel_preset,
        sampler: clip.sampler,
        steps: clip.steps,
        residual_forecast: Boolean(clip.residual_forecast),
        ref_asset_ids: clip.track === "FL2VA" ? [] : [...(clip.ref_asset_ids ?? [])],
        voice_ref_asset_id: clip.voice_ref_asset_id ?? null,
        first_frame_rel_path: clip.first_frame_rel_path ?? null,
        last_frame_rel_path: clip.last_frame_rel_path ?? null,
        previz_rel_path: clip.previz_rel_path,
        final_rel_path: clip.final_rel_path,
        prompt: clip.prompt
          ? applyVisualStyleToPrompt(
              clip.narration_zh?.trim()
                ? applyNarrationToH3Prompt(clip.prompt, clip.narration_zh)
                : clip.prompt,
              state.visual_style,
              "clip",
            )
          : clip.prompt,
      };
      if (clip.prompt_zh && clip.prompt_zh.trim()) {
        clean.prompt_zh = clip.prompt_zh.trim();
      }
      if (clip.narration_zh && clip.narration_zh.trim()) {
        clean.narration_zh = clip.narration_zh.trim();
      }
      return clean;
    }),
  };
}
