import { DEFAULT_COMFY_BRIDGE_URL } from "./comfyBridge";
import type { StorageLike } from "./storage";

export type ConceptEngine = "z_image_turbo" | "minimax_h3";

export const DEFAULT_CONCEPT_ENGINE: ConceptEngine = "z_image_turbo";

export const CONCEPT_ROOT_STORAGE_KEY = "concept_studio_local_root_v1";
export const CONCEPT_FAVORITES_STORAGE_KEY = "concept_studio_favorites_v1";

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
  const prefix = engine === "minimax_h3" ? "h3" : "zt";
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
