import type { StorageLike } from "./storage";

export const DEFAULT_COMFY_BRIDGE_URL = "http://127.0.0.1:8188";
export const PROJECT_ROOT_STORAGE_KEY = "director_local_project_root_v1";
export const PARENT_DIR_STORAGE_KEY = "director_local_parent_dir_v1";

export interface BridgePingResult {
  online: boolean;
  version?: string;
  engines?: string[];
  queueRunning?: number;
  queuePending?: number;
  error?: string;
}

export interface ProjectMediaScan {
  project_root: string;
  assets: Record<
    string,
    {
      approved: string | null;
      candidates: string[];
    }
  >;
  clips: Record<
    string,
    {
      previz: string | null;
      final: string | null;
      previz_candidates?: string[];
      final_candidates?: string[];
      keyframe?: string | null;
      keyframe_candidates?: string[];
      audio?: string | null;
    }
  >;
  rough_cut?: string | null;
  post_package?: {
    mp4: string | null;
    srt: string | null;
    fcpxml: string | null;
  } | null;
}

export interface NarrationVoicePreset {
  id: string;
  speakerId: number;
  label: string;
}

export const NARRATION_VOICE_PRESETS: readonly NarrationVoicePreset[] = [
  { id: "zm_009", speakerId: 58, label: "🎙 沉稳叙事男声 (推荐)" },
  { id: "zf_001", speakerId: 3, label: "🎙 温润讲述女声 (推荐)" },
  { id: "zm_010", speakerId: 59, label: "🎙 磁性低沉男声" },
  { id: "zf_002", speakerId: 4, label: "🎙 清雅古风女声" },
  { id: "zm_025", speakerId: 74, label: "🎙 清亮少年男声" },
  { id: "zf_018", speakerId: 20, label: "🎙 干练现代女声" },
] as const;

export interface GenerateNarrationPayload {
  project_root: string;
  clip_id: string;
  text: string;
  speaker_id?: number;
  speed?: number;
  fps?: number;
}

export interface GenerateNarrationResult {
  clip_id: string;
  audio_rel_path: string;
  duration_sec: number;
  recommended_frames: number;
  speaker_id: number;
  speed: number;
}

export interface PostPackageClipItem {
  clip_id: string;
  video_rel_path: string;
  audio_rel_path?: string | null;
  narration_zh?: string;
}

export interface ExportPostPackagePayload {
  project_root: string;
  project_title?: string;
  fps?: number;
  width?: number;
  height?: number;
  clips: PostPackageClipItem[];
}

export interface ExportPostPackageResult {
  mp4_rel_path: string;
  srt_rel_path: string;
  fcpxml_rel_path: string;
  total_duration_sec: number;
  clip_count: number;
}

export const VIDEO_RESOLUTION_PRESETS = [
  { key: "576x1024", label: "竖屏标准 576×1024 (推荐抽卡)", width: 576, height: 1024 },
  { key: "704x1248", label: "竖屏高精 704×1248 (原生720p)", width: 704, height: 1248 },
  { key: "480x832", label: "竖屏草图 480×832 (极速)", width: 480, height: 832 },
  { key: "1024x576", label: "横屏标准 1024×576 (推荐抽卡)", width: 1024, height: 576 },
  { key: "1248x704", label: "横屏高精 1248×704 (原生720p)", width: 1248, height: 704 },
  { key: "832x480", label: "横屏草图 832×480 (极速)", width: 832, height: 480 },
] as const;

export function applyVideoResolutionPresetToClips<T extends { width: number; height: number }>(
  clips: T[],
  presetKey: string,
): number {
  const preset = VIDEO_RESOLUTION_PRESETS.find((p) => p.key === presetKey);
  if (!preset) return 0;
  let updated = 0;
  for (const clip of clips) {
    if (clip.width !== preset.width || clip.height !== preset.height) {
      clip.width = preset.width;
      clip.height = preset.height;
      updated += 1;
    }
  }
  return updated;
}

export interface GenerateAssetPayload {
  project_root: string;
  asset_id: string;
  prompt: string;
  width?: number;
  height?: number;
  seed?: number;
  ref_rel_paths?: string[];
  auto_approve?: boolean;
}

export interface GenerateClipPayload {
  project_root: string;
  clip_id: string;
  prompt: string;
  width: number;
  height: number;
  frames: number;
  seed?: number;
  ref_rel_paths: string[];
  voice_rel_path?: string | null;
  render_stage?: "previz" | "final" | "ultra";
  video_engine?: "minimax_h3" | "wan22_i2v";
  use_candidate_path?: boolean;
  auto_approve?: boolean;
}

export type KeyframeEngine = "flux2_dev" | "minimax_h3";

export interface GenerateClipKeyframePayload {
  project_root: string;
  clip_id: string;
  engine?: KeyframeEngine;
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  ref_rel_paths: string[];
  auto_approve?: boolean;
}

export interface EditClipKeyframePayload {
  project_root: string;
  clip_id: string;
  prompt: string;
  prompt_zh?: string;
  seed?: number;
}

export interface ExtractLastFramePayload {
  project_root: string;
  source_video_rel_path: string;
  target_clip_id: string;
}

export interface BridgeJobStatus {
  prompt_id: string;
  status: "queued" | "running" | "done" | "error" | "aborted" | "timeout" | "unknown";
  output_rel_path?: string | null;
  error?: string | null;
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

function normalizeBaseUrl(baseUrl?: string): string {
  const clean = (baseUrl || DEFAULT_COMFY_BRIDGE_URL).trim().replace(/\/+$/, "");
  return clean || DEFAULT_COMFY_BRIDGE_URL;
}

export function loadSavedProjectRoot(projectId: string, storage?: StorageLike): string {
  const target = resolveStorage(storage);
  if (!target || !projectId) return "";
  try {
    const raw = target.getItem(PROJECT_ROOT_STORAGE_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed[projectId] === "string") {
      return parsed[projectId];
    }
  } catch {
    // Ignore corrupted storage
  }
  return "";
}

export function saveProjectRoot(projectId: string, projectRoot: string, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target || !projectId) return;
  try {
    const raw = target.getItem(PROJECT_ROOT_STORAGE_KEY);
    const parsed: Record<string, string> =
      raw && raw.trim().startsWith("{") ? JSON.parse(raw) : {};
    parsed[projectId] = projectRoot.trim();
    target.setItem(PROJECT_ROOT_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedParentDir(storage?: StorageLike): string {
  const target = resolveStorage(storage);
  if (!target) return "";
  try {
    return (target.getItem(PARENT_DIR_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function saveParentDir(parentDir: string, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(PARENT_DIR_STORAGE_KEY, parentDir.trim());
  } catch {
    // Ignore storage errors
  }
}

export function buildMediaUrl(
  projectRoot: string,
  relPath: string,
  baseUrl?: string,
  cacheBust?: number,
): string {
  const base = normalizeBaseUrl(baseUrl);
  const query = `project_root=${encodeURIComponent(projectRoot)}&rel_path=${encodeURIComponent(relPath)}`;
  const suffix = cacheBust !== undefined ? `&t=${encodeURIComponent(String(cacheBust))}` : "";
  return `${base}/director_bridge/media?${query}${suffix}`;
}

async function postJson<T>(
  url: string,
  body: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok || data.ok === false) {
    throw new Error(String(data.error || `HTTP ${res.status}`));
  }
  return data as T;
}

export async function pingBridge(
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BridgePingResult> {
  const base = normalizeBaseUrl(baseUrl);
  try {
    const res = await fetchImpl(`${base}/director_bridge/ping`, { method: "GET" });
    if (!res.ok) {
      return { online: false, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as Record<string, unknown>;
    if (data.ok !== true) {
      return { online: false, error: String(data.error || "Invalid ping response") };
    }
    return {
      online: true,
      version: typeof data.version === "string" ? data.version : undefined,
      engines: Array.isArray(data.engines) ? data.engines.map(String) : [],
      queueRunning: Number(data.queue_running || 0),
      queuePending: Number(data.queue_pending || 0),
    };
  } catch (err) {
    return {
      online: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function scanProjectMedia(
  projectRoot: string,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ProjectMediaScan> {
  const base = normalizeBaseUrl(baseUrl);
  const data = await postJson<ProjectMediaScan>(
    `${base}/director_bridge/scan_project`,
    { project_root: projectRoot },
    fetchImpl,
  );
  return {
    project_root: data.project_root || projectRoot,
    assets: data.assets || {},
    clips: data.clips || {},
    rough_cut: typeof data.rough_cut === "string" ? data.rough_cut : null,
  };
}

export async function requestGenerateAsset(
  payload: GenerateAssetPayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ prompt_id: string; seed?: number; expected_output_rel_path?: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(
    `${base}/director_bridge/generate_asset`,
    payload,
    fetchImpl,
  );
}

export async function requestApproveAsset(
  payload: { project_root: string; asset_id: string; candidate_rel_path: string },
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ approved_rel_path: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(
    `${base}/director_bridge/approve_asset`,
    payload,
    fetchImpl,
  );
}

export async function requestGenerateClip(
  payload: GenerateClipPayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ prompt_id: string; seed?: number; expected_output_rel_path?: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(
    `${base}/director_bridge/generate_clip`,
    payload,
    fetchImpl,
  );
}

export async function requestRoughCut(
  payload: {
    project_root: string;
    clip_rel_paths: string[];
    output_filename?: string;
    upscale_2k?: boolean;
  },
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ output_rel_path: string; included_count: number; upscale_2k?: boolean }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(
    `${base}/director_bridge/rough_cut`,
    payload,
    fetchImpl,
  );
}

export async function requestInitProject(
  payload: {
    parent_dir: string;
    project_id: string;
    manifest: Record<string, unknown>;
    script_md?: string;
  },
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ project_root: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/init_project`, payload, fetchImpl);
}

export async function requestSaveProject(
  payload: {
    project_root: string;
    manifest: Record<string, unknown>;
    script_md?: string;
  },
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ project_root: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/save_project`, payload, fetchImpl);
}

export async function requestApproveClip(
  payload: {
    project_root: string;
    clip_id: string;
    candidate_rel_path: string;
    render_stage: "previz" | "final" | "ultra";
  },
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ approved_rel_path: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/approve_clip`, payload, fetchImpl);
}

export async function requestGenerateClipKeyframe(
  payload: GenerateClipKeyframePayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ prompt_id: string; engine?: KeyframeEngine; seed: number; expected_output_rel_path: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/generate_clip_keyframe`, payload, fetchImpl);
}

export async function requestEditClipKeyframe(
  payload: EditClipKeyframePayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ prompt_id: string; seed: number; expected_output_rel_path: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/edit_clip_keyframe`, payload, fetchImpl);
}

export async function requestExtractLastFrame(
  payload: ExtractLastFramePayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ keyframe_rel_path: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/extract_last_frame`, payload, fetchImpl);
}

export async function requestGenerateNarration(
  payload: GenerateNarrationPayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GenerateNarrationResult> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/generate_narration`, payload, fetchImpl);
}

export async function requestExportPostPackage(
  payload: ExportPostPackagePayload,
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ExportPostPackageResult> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/export_post_package`, payload, fetchImpl);
}

export async function requestApproveClipKeyframe(
  payload: {
    project_root: string;
    clip_id: string;
    candidate_rel_path: string;
  },
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ approved_rel_path: string }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/approve_clip_keyframe`, payload, fetchImpl);
}

export async function requestPickDirectory(
  payload: { initial_dir?: string; title?: string } = {},
  baseUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ selected_dir: string; cancelled: boolean }> {
  const base = normalizeBaseUrl(baseUrl);
  return postJson(`${base}/director_bridge/pick_directory`, payload, fetchImpl);
}

export async function pollJobUntilDone(
  promptId: string,
  options?: {
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    intervalMs?: number;
    maxAttempts?: number;
    shouldAbort?: () => boolean;
  },
): Promise<BridgeJobStatus> {
  const base = normalizeBaseUrl(options?.baseUrl);
  const fetchImpl = options?.fetchImpl || fetch;
  const intervalMs = options?.intervalMs ?? 1500;
  const maxAttempts = options?.maxAttempts ?? 1200;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (options?.shouldAbort?.()) {
      return { prompt_id: promptId, status: "aborted", error: null };
    }
    const res = await fetchImpl(
      `${base}/director_bridge/job/${encodeURIComponent(promptId)}`,
      { method: "GET" },
    );
    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = {};
    }
    if (!res.ok || data.ok === false) {
      return {
        prompt_id: promptId,
        status: "error",
        output_rel_path: null,
        error: typeof data.error === "string" && data.error ? data.error : `HTTP ${res.status}`,
      };
    }
    const status = String(data.status || "unknown") as BridgeJobStatus["status"];
    if (status === "done" || status === "error") {
      return {
        prompt_id: promptId,
        status,
        output_rel_path: typeof data.output_rel_path === "string" ? data.output_rel_path : null,
        error: typeof data.error === "string" ? data.error : null,
      };
    }
    if (options?.shouldAbort?.()) {
      return { prompt_id: promptId, status: "aborted", error: null };
    }
    if (attempt + 1 < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  return { prompt_id: promptId, status: "timeout", error: "Polling timed out" };
}

export async function runSerialQueue<T>(
  items: T[],
  worker: (item: T, index: number) => Promise<void>,
  options?: {
    shouldAbort?: () => boolean;
    onProgress?: (p: { current: number; total: number }) => void;
  },
): Promise<{ completed: number; aborted: boolean; failedIndex: number | null; error?: string }> {
  let completed = 0;
  for (let i = 0; i < items.length; i += 1) {
    if (options?.shouldAbort?.()) {
      return { completed, aborted: true, failedIndex: null };
    }
    options?.onProgress?.({ current: i + 1, total: items.length });
    try {
      await worker(items[i], i);
      completed += 1;
    } catch (err) {
      return {
        completed,
        aborted: false,
        failedIndex: i,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return { completed, aborted: false, failedIndex: null };
}
