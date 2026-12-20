import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { lintManifest } from "../linter";
import { createDemoWorkspaceState, toProjectManifest } from "../state";
import {
  STORAGE_KEY,
  createBlankProject,
  deleteProject,
  duplicateProject,
  importManifestToWorkspaceState,
  listProjects,
  loadInitialWorkspaceState,
  loadProjectSnapshot,
  saveProjectSnapshot,
  type StorageLike,
} from "../storage";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SHARED_FIXTURES_DIR =
  process.env.H3_KIT_FIXTURES_DIR ||
  resolve(__dirname, "../../../../../../Gemini/PromptAssistant_H3_Kit/tests/fixtures");

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("director storage & manifest import (TDD)", () => {
  it("saves, lists, loads, duplicates, and protects the last project on delete", () => {
    const store = createMemoryStorage();
    const demo = createDemoWorkspaceState();
    saveProjectSnapshot(demo, store);

    const blank = createBlankProject("new_ad_01", "新品广告草稿");
    saveProjectSnapshot(blank, store);

    const list1 = listProjects(store);
    expect(list1.map((p) => p.project_id)).toContain("tea_tvc_demo");
    expect(list1.map((p) => p.project_id)).toContain("new_ad_01");

    const loaded = loadProjectSnapshot("new_ad_01", store);
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe("新品广告草稿");

    const dup = duplicateProject(loaded!, store);
    expect(dup.project_id).toBe("new_ad_01_copy");
    expect(listProjects(store).length).toBe(3);

    // Delete 2 of 3 projects -> remaining 1
    deleteProject("new_ad_01_copy", store);
    deleteProject("new_ad_01", store);
    expect(listProjects(store).length).toBe(1);

    // Attempt to delete the last remaining project -> protected & falls back to clean blank project
    const delLast = deleteProject("tea_tvc_demo", store);
    expect(delLast.fallbackUsed).toBe(true);
    expect(delLast.activeState.project_id).toBe("my_project");
    expect(delLast.activeState.scenes).toEqual([]);
    expect(delLast.activeState.assets).toEqual([]);
    expect(delLast.activeState.clips).toEqual([]);
    expect(listProjects(store).length).toBe(1);
  });

  it("loads a clean blank project by default when storage is empty (no demo test data)", () => {
    const store = createMemoryStorage();
    const initial = loadInitialWorkspaceState(store);
    expect(initial.project_id).toBe("my_project");
    expect(initial.title).toBe("未命名项目");
    expect(initial.creative_brief).toBe("");
    expect(initial.scenes).toEqual([]);
    expect(initial.assets).toEqual([]);
    expect(initial.clips).toEqual([]);
    expect(initial.coCreationMessages).toEqual([]);
  });

  it("imports valid v1.1 fixture 00_valid_minimal.json 1:1 and re-exports cleanly", () => {
    const raw = readFileSync(resolve(SHARED_FIXTURES_DIR, "00_valid_minimal.json"), "utf-8");
    const parsedOriginal = JSON.parse(raw);

    const res = importManifestToWorkspaceState(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.state.project_id).toBe(parsedOriginal.project_id);
    expect(res.state.title).toBe(parsedOriginal.title);
    expect(res.state.genre_preset).toBe(parsedOriginal.genre_preset);
    expect(res.state.hardware_tier).toBe(parsedOriginal.hardware_tier);
    expect(res.state.assets).toEqual(parsedOriginal.assets);
    expect(res.state.clips.length).toBe(parsedOriginal.clips.length);
    expect(res.state.scenes.length).toBeGreaterThan(0);

    // Re-export must match v1.1 fields 1:1 and pass lintManifest with zero errors
    const reExported = toProjectManifest(res.state);
    expect(reExported).toEqual(parsedOriginal);
    const lint = lintManifest(reExported);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });

  it("handles duplicate project_id conflict with check, copy, and overwrite strategies", () => {
    const store = createMemoryStorage();
    const raw = readFileSync(resolve(SHARED_FIXTURES_DIR, "00_valid_minimal.json"), "utf-8");
    const originalId = JSON.parse(raw).project_id as string;

    const first = importManifestToWorkspaceState(raw, { storage: store });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    saveProjectSnapshot(first.state, store);

    // Check mode flags conflict without mutating storage
    const checkRes = importManifestToWorkspaceState(raw, {
      storage: store,
      conflictStrategy: "check",
    });
    expect(checkRes.ok).toBe(false);
    if (checkRes.ok) return;
    expect(checkRes.conflict).toBe(true);
    if (!checkRes.conflict) return;
    expect(checkRes.suggestedCopyId).toBe(`${originalId}_copy`);

    // Copy mode creates a _copy project_id
    const copyRes = importManifestToWorkspaceState(raw, {
      storage: store,
      conflictStrategy: "copy",
    });
    expect(copyRes.ok).toBe(true);
    if (!copyRes.ok) return;
    expect(copyRes.resolvedProjectId).toBe(`${originalId}_copy`);
    expect(copyRes.state.project_id).toBe(`${originalId}_copy`);

    // Overwrite mode keeps original project_id
    const overwriteRes = importManifestToWorkspaceState(raw, {
      storage: store,
      conflictStrategy: "overwrite",
    });
    expect(overwriteRes.ok).toBe(true);
    if (!overwriteRes.ok) return;
    expect(overwriteRes.resolvedProjectId).toBe(originalId);
  });

  it("rejects invalid JSON and non-v1.1 manifests without mutating existing drafts", () => {
    const store = createMemoryStorage();
    const demo = createDemoWorkspaceState();
    saveProjectSnapshot(demo, store);
    const beforeRaw = store.getItem(STORAGE_KEY);

    const badSyntax = importManifestToWorkspaceState("{ not valid json", { storage: store });
    expect(badSyntax.ok).toBe(false);
    if (!badSyntax.ok) {
      expect(badSyntax.errors.length).toBeGreaterThan(0);
    }

    const badSchema = importManifestToWorkspaceState(
      JSON.stringify({ schema_version: "0.9", project_id: "bad", assets: [], clips: [] }),
      { storage: store },
    );
    expect(badSchema.ok).toBe(false);
    if (!badSchema.ok) {
      expect(badSchema.errors.some((e) => e.includes("schema_version"))).toBe(true);
    }

    // Existing storage must remain untouched
    expect(store.getItem(STORAGE_KEY)).toBe(beforeRaw);
  });

  it("never persists API keys or transient secrets into localStorage", () => {
    const store = createMemoryStorage();
    const state = createDemoWorkspaceState() as any;
    state.apiKey = "sk-secret-do-not-save";
    state.aiConfig = { apiKey: "sk-nested-secret", baseUrl: "https://example.com" };

    saveProjectSnapshot(state, store);
    const rawSaved = store.getItem(STORAGE_KEY) || "";
    expect(rawSaved).not.toContain("sk-secret-do-not-save");
    expect(rawSaved).not.toContain("sk-nested-secret");
    expect(rawSaved).not.toContain("apiKey");
  });
});
