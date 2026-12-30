import type { CanvasLayoutState } from "./canvasLayout";
import type { VisualStyleConfig } from "./visualStyle";
import { lintManifest } from "./linter";
import type {
  GenrePreset,
  HardwareTier,
  ManifestAsset,
  ManifestClip,
  ProjectManifest,
} from "./schema";
import {
  type CoCreationMessage,
  type DirectorAgentLog,
  type DirectorClip,
  type DirectorScene,
  type DirectorWorkspaceState,
  type EpisodeUnit,
} from "./state";

export const STORAGE_KEY = "prompt_assistant_director_projects_v1";
export const ACTIVE_PROJECT_KEY = "prompt_assistant_director_active_project_v1";
export const CUSTOM_SKILL_STORAGE_KEY = "director_custom_skill_v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface ProjectSummary {
  project_id: string;
  title: string;
  genre_preset: GenrePreset;
  hardware_tier: HardwareTier;
  updatedAt: string;
}

export interface StoredProjectSnapshot {
  project_id: string;
  title: string;
  genre_preset: GenrePreset;
  hardware_tier: HardwareTier;
  creative_brief: string;
  target_duration_sec?: number;
  episode_units?: EpisodeUnit[];
  active_unit_id?: string | null;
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
  updatedAt: string;
}

interface StoredProjectMap {
  version: 1;
  projects: Record<string, StoredProjectSnapshot>;
}

export interface DeleteProjectResult {
  deleted: boolean;
  fallbackUsed: boolean;
  activeState: DirectorWorkspaceState;
  projects: ProjectSummary[];
}

export interface ImportManifestOptions {
  existingIds?: string[];
  storage?: StorageLike;
  conflictStrategy?: "check" | "overwrite" | "copy";
}

export type ImportManifestResult =
  | {
      ok: true;
      state: DirectorWorkspaceState;
      warnings: string[];
      resolvedProjectId: string;
      copiedFromConflict: boolean;
    }
  | {
      ok: false;
      conflict?: false;
      errors: string[];
      warnings: string[];
    }
  | {
      ok: false;
      conflict: true;
      existingProjectId: string;
      suggestedCopyId: string;
      errors: string[];
      warnings: string[];
      previewState: DirectorWorkspaceState;
    };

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

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function readProjectMap(storage?: StorageLike): StoredProjectMap {
  const target = resolveStorage(storage);
  if (!target) {
    return { version: 1, projects: {} };
  }
  try {
    const raw = target.getItem(STORAGE_KEY);
    if (!raw) return { version: 1, projects: {} };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.projects && typeof parsed.projects === "object") {
      return {
        version: 1,
        projects: parsed.projects as Record<string, StoredProjectSnapshot>,
      };
    }
  } catch {
    // Ignore corrupted storage and start clean
  }
  return { version: 1, projects: {} };
}

function writeProjectMap(map: StoredProjectMap, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

function sanitizeSnapshot(state: DirectorWorkspaceState): StoredProjectSnapshot {
  const projectId = String(state.project_id || "").trim() || "untitled_project";
  return {
    project_id: projectId,
    title: String(state.title || projectId),
    genre_preset: state.genre_preset,
    hardware_tier: state.hardware_tier,
    creative_brief: String(state.creative_brief || ""),
    target_duration_sec:
      typeof state.target_duration_sec === "number" && state.target_duration_sec > 0
        ? state.target_duration_sec
        : 90,
    episode_units: deepClone(
      (state.episode_units || []).map((u) => ({
        unit_id: String(u.unit_id),
        title: String(u.title),
        summary: String(u.summary || ""),
        ...(u.hook ? { hook: String(u.hook) } : {}),
      })),
    ),
    active_unit_id: state.active_unit_id ?? null,
    scenes: deepClone(
      (state.scenes || []).map((s) => ({
        scene_id: String(s.scene_id),
        ...(s.unit_id ? { unit_id: String(s.unit_id) } : {}),
        title: String(s.title),
        script: String(s.script),
        locked: Boolean(s.locked),
        needs_update: Boolean(s.needs_update),
      })),
    ),
    assets: deepClone(state.assets || []),
    clips: deepClone(state.clips || []),
    agent_logs: deepClone(
      (state.agent_logs || []).map((log) => ({
        role: log.role,
        scene_id: log.scene_id ?? null,
        engine: log.engine,
        summary: String(log.summary),
        timestamp: String(log.timestamp),
      })),
    ),
    coCreationMessages: deepClone(
      (state.coCreationMessages || []).map((msg) => ({
        id: String(msg.id),
        role: msg.role,
        content: String(msg.content),
        ...(msg.engine ? { engine: msg.engine } : {}),
        timestamp: String(msg.timestamp),
      })),
    ),
    ...(state.unified_script !== undefined ? { unified_script: String(state.unified_script) } : {}),
    ...(state.local_project_root ? { local_project_root: String(state.local_project_root) } : {}),
    ...(state.visual_style ? { visual_style: deepClone(state.visual_style) } : {}),
    ...(state.canvas_layout ? { canvas_layout: deepClone(state.canvas_layout) } : {}),
    stale_asset_ids: Array.isArray(state.stale_asset_ids) ? [...state.stale_asset_ids] : [],
    stale_clip_ids: Array.isArray(state.stale_clip_ids) ? [...state.stale_clip_ids] : [],
    updatedAt: new Date().toISOString(),
  };
}

function hydrateSnapshot(snap: StoredProjectSnapshot): DirectorWorkspaceState {
  return {
    project_id: snap.project_id,
    title: snap.title,
    genre_preset: snap.genre_preset,
    hardware_tier: snap.hardware_tier,
    creative_brief: snap.creative_brief || "",
    target_duration_sec:
      typeof snap.target_duration_sec === "number" && snap.target_duration_sec > 0
        ? snap.target_duration_sec
        : 90,
    episode_units: deepClone(snap.episode_units || []),
    active_unit_id: snap.active_unit_id ?? null,
    scenes: deepClone(snap.scenes || []),
    assets: deepClone(snap.assets || []),
    clips: deepClone(snap.clips || []),
    agent_logs: deepClone(snap.agent_logs || []),
    coCreationMessages: deepClone(snap.coCreationMessages || []),
    ...(snap.unified_script !== undefined ? { unified_script: String(snap.unified_script) } : {}),
    ...(snap.local_project_root ? { local_project_root: String(snap.local_project_root) } : {}),
    ...(snap.visual_style ? { visual_style: deepClone(snap.visual_style) } : {}),
    ...(snap.canvas_layout ? { canvas_layout: deepClone(snap.canvas_layout) } : {}),
    stale_asset_ids: Array.isArray(snap.stale_asset_ids) ? [...snap.stale_asset_ids] : [],
    stale_clip_ids: Array.isArray(snap.stale_clip_ids) ? [...snap.stale_clip_ids] : [],
    lastAgentUndo: null,
    lastAgentError: null,
  };
}

export function generateUniqueCopyId(baseId: string, existingIds: Iterable<string>): string {
  const used = new Set(existingIds);
  const cleanBase = String(baseId || "director_project").trim() || "director_project";
  let candidate = `${cleanBase}_copy`;
  let counter = 2;
  while (used.has(candidate)) {
    candidate = `${cleanBase}_copy_${counter}`;
    counter += 1;
  }
  return candidate;
}

export function getActiveProjectId(storage?: StorageLike): string | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return target.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(projectId: string, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(ACTIVE_PROJECT_KEY, projectId);
  } catch {
    // Ignore storage errors
  }
}

export function loadCustomSkill(storage?: StorageLike): string {
  const target = resolveStorage(storage);
  if (!target) return "";
  try {
    return target.getItem(CUSTOM_SKILL_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function saveCustomSkill(content: string, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    const cleaned = String(content || "").trim();
    if (!cleaned) {
      if (typeof target.removeItem === "function") {
        target.removeItem(CUSTOM_SKILL_STORAGE_KEY);
      } else {
        target.setItem(CUSTOM_SKILL_STORAGE_KEY, "");
      }
    } else {
      target.setItem(CUSTOM_SKILL_STORAGE_KEY, cleaned);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function listProjects(storage?: StorageLike): ProjectSummary[] {
  const map = readProjectMap(storage);
  return Object.values(map.projects)
    .map((p) => ({
      project_id: p.project_id,
      title: p.title,
      genre_preset: p.genre_preset,
      hardware_tier: p.hardware_tier,
      updatedAt: p.updatedAt,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function saveProjectSnapshot(
  state: DirectorWorkspaceState,
  storage?: StorageLike,
): StoredProjectSnapshot {
  const map = readProjectMap(storage);
  const snapshot = sanitizeSnapshot(state);
  map.projects[snapshot.project_id] = snapshot;
  writeProjectMap(map, storage);
  setActiveProjectId(snapshot.project_id, storage);
  return snapshot;
}

export function loadProjectSnapshot(
  projectId: string,
  storage?: StorageLike,
): DirectorWorkspaceState | null {
  const map = readProjectMap(storage);
  const snap = map.projects[projectId];
  if (!snap) return null;
  setActiveProjectId(projectId, storage);
  return hydrateSnapshot(snap);
}

export function createBlankProject(
  projectId?: string,
  title?: string,
): DirectorWorkspaceState {
  const id = (projectId || "my_project").trim() || "my_project";
  const displayTitle = (title || "未命名项目").trim() || "未命名项目";
  return {
    project_id: id,
    title: displayTitle,
    genre_preset: "commercial_tvc",
    hardware_tier: "flagship_24g",
    creative_brief: "",
    target_duration_sec: 90,
    episode_units: [],
    active_unit_id: null,
    scenes: [],
    assets: [],
    clips: [],
    agent_logs: [],
    coCreationMessages: [],
    stale_asset_ids: [],
    stale_clip_ids: [],
    lastAgentUndo: null,
    lastAgentError: null,
  };
}

export function duplicateProject(
  sourceState: DirectorWorkspaceState,
  storage?: StorageLike,
): DirectorWorkspaceState {
  const existingIds = listProjects(storage).map((p) => p.project_id);
  const newId = generateUniqueCopyId(sourceState.project_id, existingIds);
  const cloned = hydrateSnapshot(sanitizeSnapshot(sourceState));
  cloned.project_id = newId;
  cloned.title = `${sourceState.title || sourceState.project_id} (副本)`;
  saveProjectSnapshot(cloned, storage);
  return cloned;
}

export function deleteProject(
  projectId: string,
  storage?: StorageLike,
): DeleteProjectResult {
  const map = readProjectMap(storage);
  const keys = Object.keys(map.projects);

  if (keys.length <= 1) {
    // Protect against emptying the draft box: reset to a clean blank project
    const blank = createBlankProject("my_project", "未命名项目");
    const freshMap: StoredProjectMap = {
      version: 1,
      projects: {
        [blank.project_id]: sanitizeSnapshot(blank),
      },
    };
    writeProjectMap(freshMap, storage);
    setActiveProjectId(blank.project_id, storage);
    return {
      deleted: Boolean(map.projects[projectId]),
      fallbackUsed: true,
      activeState: blank,
      projects: listProjects(storage),
    };
  }

  const existed = Boolean(map.projects[projectId]);
  delete map.projects[projectId];
  writeProjectMap(map, storage);

  const remaining = listProjects(storage);
  const nextId = remaining[0]?.project_id;
  const activeState = (nextId && loadProjectSnapshot(nextId, storage)) || createBlankProject();
  return {
    deleted: existed,
    fallbackUsed: false,
    activeState,
    projects: remaining,
  };
}

export function loadInitialWorkspaceState(storage?: StorageLike): DirectorWorkspaceState {
  const projects = listProjects(storage);
  const activeId = getActiveProjectId(storage);
  if (activeId) {
    const found = loadProjectSnapshot(activeId, storage);
    if (found) return found;
  }
  if (projects.length > 0) {
    const first = loadProjectSnapshot(projects[0].project_id, storage);
    if (first) return first;
  }
  const blank = createBlankProject("my_project", "未命名项目");
  saveProjectSnapshot(blank, storage);
  return blank;
}

function inferSceneIdFromClipId(clipId: string): string {
  const trimmed = String(clipId || "").trim();
  const match = trimmed.match(/^([A-Za-z]+\d+)_/);
  if (match) return match[1];
  const parts = trimmed.split("_");
  if (parts.length > 1 && parts[0]) return parts[0];
  return "SC01";
}

function reconstructScenesAndClips(rawClips: ManifestClip[]): {
  scenes: DirectorScene[];
  clips: DirectorClip[];
} {
  const sceneMap = new Map<string, { title: string; prompts: string[] }>();
  const clips: DirectorClip[] = rawClips.map((clip) => {
    const sceneId = inferSceneIdFromClipId(clip.clip_id);
    if (!sceneMap.has(sceneId)) {
      sceneMap.set(sceneId, {
        title: `场次 ${sceneId}`,
        prompts: [],
      });
    }
    sceneMap.get(sceneId)!.prompts.push(`[${clip.clip_id}] ${clip.prompt}`);
    return {
      ...deepClone(clip),
      scene_id: sceneId,
      needs_update: false,
    };
  });

  const scenes: DirectorScene[] = [];
  if (sceneMap.size === 0) {
    scenes.push({
      scene_id: "SC01",
      title: "场次 SC01",
      script: "已导入项目，当前暂无镜头，可在此补充剧本并编译分镜。",
      locked: false,
      needs_update: false,
    });
  } else {
    for (const [sceneId, info] of sceneMap.entries()) {
      scenes.push({
        scene_id: sceneId,
        title: info.title,
        script: info.prompts.join("\n"),
        locked: false,
        needs_update: false,
      });
    }
  }

  return { scenes, clips };
}

export function importManifestToWorkspaceState(
  rawJsonText: string,
  options?: ImportManifestOptions,
): ImportManifestResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      errors: [`JSON 语法解析失败: ${msg}`],
      warnings: [],
    };
  }

  const lint = lintManifest(parsed);
  const formattedErrors = lint.errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message));
  const formattedWarnings = lint.warnings.map((w) => (w.path ? `${w.path}: ${w.message}` : w.message));
  if (!lint.valid) {
    return {
      ok: false,
      errors: formattedErrors,
      warnings: formattedWarnings,
    };
  }

  const manifest = parsed as ProjectManifest;
  const { scenes, clips } = reconstructScenesAndClips(manifest.clips);
  const state: DirectorWorkspaceState = {
    project_id: manifest.project_id,
    title: manifest.title || manifest.project_id,
    genre_preset: manifest.genre_preset,
    hardware_tier: manifest.hardware_tier,
    creative_brief: `导入自 project_manifest.json (${manifest.project_id})`,
    target_duration_sec: 90,
    episode_units: [],
    active_unit_id: null,
    scenes,
    assets: deepClone(manifest.assets),
    clips,
    agent_logs: [],
    coCreationMessages: [],
    stale_asset_ids: [],
    stale_clip_ids: [],
    lastAgentUndo: null,
    lastAgentError: null,
  };

  const existingIds = new Set<string>(
    options?.existingIds ?? (options?.storage ? listProjects(options.storage).map((p) => p.project_id) : []),
  );

  const hasConflict = existingIds.has(manifest.project_id);
  const strategy = options?.conflictStrategy ?? "overwrite";

  if (hasConflict && strategy === "check") {
    const suggestedCopyId = generateUniqueCopyId(manifest.project_id, existingIds);
    return {
      ok: false,
      conflict: true,
      existingProjectId: manifest.project_id,
      suggestedCopyId,
      errors: [`草稿箱已存在同名项目 "${manifest.project_id}"，请选择覆盖或保存为副本 "${suggestedCopyId}"。`],
      warnings: formattedWarnings,
      previewState: state,
    };
  }

  if (hasConflict && strategy === "copy") {
    const copyId = generateUniqueCopyId(manifest.project_id, existingIds);
    state.project_id = copyId;
    return {
      ok: true,
      state,
      warnings: formattedWarnings,
      resolvedProjectId: copyId,
      copiedFromConflict: true,
    };
  }

  return {
    ok: true,
    state,
    warnings: formattedWarnings,
    resolvedProjectId: state.project_id,
    copiedFromConflict: false,
  };
}
