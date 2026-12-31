import { DEFAULT_COMFY_BRIDGE_URL } from "./comfyBridge";
import type { AssetType, ManifestAsset } from "./schema";
import { loadProjectSnapshot, saveProjectSnapshot, type StorageLike } from "./storage";

export type ConceptEngine = "flux2_dev" | "z_image_turbo" | "minimax_h3";

export const DEFAULT_CONCEPT_ENGINE: ConceptEngine = "z_image_turbo";

export const CONCEPT_ROOT_STORAGE_KEY = "concept_studio_local_root_v1";
export const CONCEPT_FAVORITES_STORAGE_KEY = "concept_studio_favorites_v1";
export const CONCEPT_STYLE_ANCHORS_STORAGE_KEY = "concept_studio_style_anchors_v1";

export type StyleAnchorSlot = "texture" | "color";
export type StyleTargetMode = "new_scene" | "character_turnaround" | "free_evolve";

export interface StyleAnchorRef {
  conceptId: string;
  relPath: string;
}

export interface StyleAnchorsState {
  enabled: boolean;
  texture: StyleAnchorRef | null;
  color: StyleAnchorRef | null;
  targetMode: StyleTargetMode;
}

export function createEmptyStyleAnchorsState(): StyleAnchorsState {
  return {
    enabled: true,
    texture: null,
    color: null,
    targetMode: "new_scene",
  };
}

export const CONCEPT_RESOLUTION_PRESETS = [
  { key: "1536x864", label: "16:9 电影横屏 1536×864 (推荐)", width: 1536, height: 864 },
  { key: "864x1536", label: "9:16 短剧竖屏 864×1536", width: 864, height: 1536 },
  { key: "1280x1280", label: "1:1 概念方图 1280×1280", width: 1280, height: 1280 },
  { key: "2560x1440", label: "16:9 4MP 超清 2560×1440", width: 2560, height: 1440 },
] as const;

export interface ConceptItem {
  concept_id: string;
  rel_path: string;
  engine: string;
  prompt: string;
  prompt_zh: string;
  negative_prompt?: string;
  negative_prompt_zh?: string;
  width: number;
  height: number;
  seed: number;
  ref_rel_paths: string[];
  created_at: number;
  size_bytes: number;
}

export interface GenerateConceptRequest {
  conceptRoot: string;
  conceptId: string;
  engine?: ConceptEngine;
  prompt: string;
  promptZh?: string;
  negativePrompt?: string;
  negativePromptZh?: string;
  width?: number;
  height?: number;
  seed?: number;
  refRelPaths?: string[];
}

export interface GenerateConceptResponse {
  ok: boolean;
  prompt_id: string;
  concept_id: string;
  engine: string;
  seed: number;
  expected_output_rel_path: string;
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildConceptId(engine: ConceptEngine = DEFAULT_CONCEPT_ENGINE, index = 0): string {
  const prefix = engine === "flux2_dev" ? "fx2" : engine === "minimax_h3" ? "h3" : "zt";
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `concept_${prefix}_${stamp}_${index + 1}_${rand}`;
}

export function loadSavedConceptRoot(storage?: StorageLike): string {
  const s = resolveStorage(storage);
  if (!s) return "";
  try {
    return String(s.getItem(CONCEPT_ROOT_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function saveConceptRoot(root: string, storage?: StorageLike): void {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    const trimmed = String(root || "").trim();
    if (trimmed) {
      s.setItem(CONCEPT_ROOT_STORAGE_KEY, trimmed);
    } else if (typeof s.removeItem === "function") {
      s.removeItem(CONCEPT_ROOT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadConceptFavorites(storage?: StorageLike): string[] {
  const s = resolveStorage(storage);
  if (!s) return [];
  try {
    const raw = s.getItem(CONCEPT_FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toggleConceptFavorite(conceptId: string, storage?: StorageLike): string[] {
  const id = String(conceptId || "").trim();
  const current = loadConceptFavorites(storage);
  if (!id) return current;
  const exists = current.includes(id);
  const next = exists ? current.filter((x) => x !== id) : [id, ...current];
  const s = resolveStorage(storage);
  if (s) {
    try {
      s.setItem(CONCEPT_FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

function normalizeAnchorRef(raw: unknown): StyleAnchorRef | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const relPath = String(obj.relPath || "").trim();
  const conceptId = String(obj.conceptId || "").trim();
  if (!relPath) return null;
  return { conceptId: conceptId || relPath, relPath };
}

export function loadStyleAnchors(conceptRoot: string, storage?: StorageLike): StyleAnchorsState {
  const fallback = createEmptyStyleAnchorsState();
  const key = String(conceptRoot || "").trim().toLowerCase();
  const s = resolveStorage(storage);
  if (!key || !s) return fallback;
  try {
    const raw = s.getItem(CONCEPT_STYLE_ANCHORS_STORAGE_KEY);
    if (!raw) return fallback;
    const all = JSON.parse(raw);
    const entry = all && typeof all === "object" ? all[key] : null;
    if (!entry || typeof entry !== "object") return fallback;
    const mode =
      entry.targetMode === "character_turnaround" || entry.targetMode === "free_evolve"
        ? entry.targetMode
        : "new_scene";
    return {
      enabled: typeof entry.enabled === "boolean" ? entry.enabled : true,
      texture: normalizeAnchorRef(entry.texture),
      color: normalizeAnchorRef(entry.color),
      targetMode: mode,
    };
  } catch {
    return fallback;
  }
}

export function saveStyleAnchors(
  conceptRoot: string,
  state: StyleAnchorsState,
  storage?: StorageLike,
): void {
  const key = String(conceptRoot || "").trim().toLowerCase();
  const s = resolveStorage(storage);
  if (!key || !s) return;
  try {
    const raw = s.getItem(CONCEPT_STYLE_ANCHORS_STORAGE_KEY);
    const all = raw ? JSON.parse(raw) : {};
    const bucket = all && typeof all === "object" ? all : {};
    bucket[key] = {
      enabled: Boolean(state.enabled),
      texture: normalizeAnchorRef(state.texture),
      color: normalizeAnchorRef(state.color),
      targetMode: state.targetMode || "new_scene",
    };
    s.setItem(CONCEPT_STYLE_ANCHORS_STORAGE_KEY, JSON.stringify(bucket));
  } catch {
    // Ignore storage errors
  }
}

export async function requestGenerateConcept(
  req: GenerateConceptRequest,
  baseUrl: string = DEFAULT_COMFY_BRIDGE_URL,
): Promise<GenerateConceptResponse> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/director_bridge/generate_concept`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      concept_root: req.conceptRoot,
      concept_id: req.conceptId,
      engine: req.engine || DEFAULT_CONCEPT_ENGINE,
      prompt: req.prompt,
      prompt_zh: req.promptZh || "",
      negative_prompt: req.negativePrompt || "",
      negative_prompt_zh: req.negativePromptZh || "",
      width: req.width ?? 1536,
      height: req.height ?? 864,
      seed: req.seed,
      ref_rel_paths: req.refRelPaths || [],
    }),
  });
  const data = await resp.json();
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return data as GenerateConceptResponse;
}

export async function requestListConcepts(
  conceptRoot: string,
  baseUrl: string = DEFAULT_COMFY_BRIDGE_URL,
): Promise<ConceptItem[]> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/director_bridge/list_concepts`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      concept_root: conceptRoot,
    }),
  });
  const data = await resp.json();
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return Array.isArray(data.items) ? (data.items as ConceptItem[]) : [];
}

export type ConceptToolType = "qwen_edit" | "split_layers" | "remove_bg";

export interface ConceptToolRequest {
  conceptRoot: string;
  sourceRelPath: string;
  outputId: string;
  tool: ConceptToolType;
  prompt?: string;
  promptZh?: string;
  layers?: number;
  seed?: number;
}

export interface ConceptToolResponse {
  ok: boolean;
  prompt_id: string;
  tool: ConceptToolType;
  output_ids: string[];
  expected_output_rel_paths: string[];
  seed?: number;
}

export async function requestConceptTool(
  req: ConceptToolRequest,
  baseUrl: string = DEFAULT_COMFY_BRIDGE_URL,
): Promise<ConceptToolResponse> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/director_bridge/concept_tool`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      concept_root: req.conceptRoot,
      source_rel_path: req.sourceRelPath,
      output_id: req.outputId,
      tool: req.tool,
      prompt: req.prompt || "",
      prompt_zh: req.promptZh || "",
      layers: req.layers ?? 4,
      seed: req.seed,
    }),
  });
  const data = await resp.json();
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return data as ConceptToolResponse;
}

export interface ImportConceptToAssetRequest {
  conceptRoot: string;
  conceptRelPath: string;
  projectRoot: string;
  assetId: string;
}

export interface ImportConceptToAssetResponse {
  ok: boolean;
  asset_id: string;
  approved_rel_path: string;
  candidate_rel_path: string;
}

export async function requestImportConceptToAsset(
  req: ImportConceptToAssetRequest,
  baseUrl: string = DEFAULT_COMFY_BRIDGE_URL,
): Promise<ImportConceptToAssetResponse> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/director_bridge/import_concept_to_asset`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      concept_root: req.conceptRoot,
      concept_rel_path: req.conceptRelPath,
      project_root: req.projectRoot,
      asset_id: req.assetId,
    }),
  });
  const data = await resp.json();
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return data as ImportConceptToAssetResponse;
}

export interface UpsertConceptAssetInput {
  projectId: string;
  mode: "create" | "bind";
  assetId: string;
  name: string;
  type: AssetType;
  prompt: string;
  promptZh: string;
  approvedRelPath: string;
  storage?: StorageLike;
}

export function upsertConceptAssetIntoDirectorProject(
  input: UpsertConceptAssetInput,
): { ok: boolean; asset?: ManifestAsset; error?: string } {
  const safeId = String(input.assetId || "").trim().replace(/[^A-Za-z0-9_-]/g, "_");
  if (!safeId) {
    return { ok: false, error: "资产 ID 不能为空" };
  }
  const snap = loadProjectSnapshot(input.projectId, input.storage);
  if (!snap) {
    return { ok: false, error: `未找到目标导演项目 (${input.projectId})` };
  }

  const normalizedRel = input.approvedRelPath || `01_assets/${safeId}.png`;
  const existingIdx = snap.assets.findIndex((a) => a.asset_id === safeId);
  let finalAsset: ManifestAsset;

  if (existingIdx >= 0) {
    const prev = snap.assets[existingIdx];
    finalAsset = {
      ...prev,
      name: input.name.trim() || prev.name || safeId,
      type: input.type || prev.type,
      status: "approved",
      prompt: input.prompt.trim() || prev.prompt || "",
      prompt_zh: input.promptZh.trim() || prev.prompt_zh || "",
      prompt_zh_dirty: false,
      output_rel_path: normalizedRel,
      candidate_prefix: `01_assets/_candidates/${safeId}`,
    };
    snap.assets.splice(existingIdx, 1, finalAsset);
  } else {
    finalAsset = {
      asset_id: safeId,
      name: input.name.trim() || safeId,
      type: input.type,
      tier: "hero",
      status: "approved",
      prompt: input.prompt.trim(),
      prompt_zh: input.promptZh.trim(),
      prompt_zh_dirty: false,
      output_rel_path: normalizedRel,
      candidate_prefix: `01_assets/_candidates/${safeId}`,
    };
    snap.assets.push(finalAsset);
  }

  if (Array.isArray(snap.stale_asset_ids)) {
    snap.stale_asset_ids = snap.stale_asset_ids.filter((id) => id !== safeId);
  }

  saveProjectSnapshot(snap as any, input.storage);

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(
      new CustomEvent("director-asset-imported", {
        detail: { projectId: input.projectId, assetId: safeId, approvedRelPath: normalizedRel },
      }),
    );
  }

  return { ok: true, asset: finalAsset };
}
