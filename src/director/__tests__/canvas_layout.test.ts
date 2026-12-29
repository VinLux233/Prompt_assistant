import { describe, expect, it } from "vitest";

import {
  buildAutoCanvasLayout,
  clampZoom,
  computeFitViewport,
  computeReferenceWires,
  mergeCanvasLayout,
} from "../canvasLayout";
import { buildScopedManifest } from "../exporter";
import { lintManifest } from "../linter";
import { createDemoWorkspaceState } from "../state";
import { loadProjectSnapshot, saveProjectSnapshot, type StorageLike } from "../storage";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe("canvasLayout", () => {
  it("clamps zoom to [0.25, 2.0]", () => {
    expect(clampZoom(0.1)).toBe(0.25);
    expect(clampZoom(0.25)).toBe(0.25);
    expect(clampZoom(1.25)).toBe(1.25);
    expect(clampZoom(3.5)).toBe(2.0);
  });

  it("builds non-overlapping left-to-right auto layout for spec, script, assets and clips", () => {
    const demo = createDemoWorkspaceState();
    const cards = buildAutoCanvasLayout(demo.assets, demo.clips);

    expect(cards.spec).toBeDefined();
    expect(cards.script).toBeDefined();
    expect(cards.spec.x).toBeLessThan(cards.script.x);

    for (const asset of demo.assets) {
      const pos = cards[`asset:${asset.asset_id}`];
      expect(pos).toBeDefined();
      expect(pos.x).toBeGreaterThan(cards.script.x);
    }

    for (const clip of demo.clips) {
      const pos = cards[`clip:${clip.clip_id}`];
      expect(pos).toBeDefined();
      expect(pos.x).toBeGreaterThan(cards[`asset:${demo.assets[0].asset_id}`].x);
    }

    expect(cards.rough_cut).toBeDefined();
    expect(cards.rough_cut.x).toBeGreaterThan(cards[`clip:${demo.clips[0].clip_id}`].x);
  });

  it("merges existing dragged coordinates, adds new cards, and prunes deleted cards", () => {
    const demo = createDemoWorkspaceState();
    const initial = mergeCanvasLayout(undefined, demo.assets, demo.clips);

    const moved = {
      viewport: { x: 120, y: -40, zoom: 0.85 },
      cards: {
        ...initial.cards,
        [`asset:${demo.assets[0].asset_id}`]: { x: 777, y: 333 },
        "asset:deleted_ghost": { x: 999, y: 999 },
      },
    };

    const nextAssets = [
      ...demo.assets,
      {
        asset_id: "prop_new_cup",
        name: "New Cup",
        type: "prop" as const,
        tier: "transient" as const,
        status: "pending" as const,
        prompt: "Minimalist ceramic cup",
        output_rel_path: "01_assets/prop_new_cup.png",
        candidate_prefix: "01_assets/_candidates/prop_new_cup",
      },
    ];

    const merged = mergeCanvasLayout(moved, nextAssets, demo.clips);
    expect(merged.viewport).toEqual({ x: 120, y: -40, zoom: 0.85 });
    expect(merged.cards[`asset:${demo.assets[0].asset_id}`]).toEqual({ x: 777, y: 333 });
    expect(merged.cards["asset:prop_new_cup"]).toBeDefined();
    expect(merged.cards["asset:deleted_ghost"]).toBeUndefined();
  });

  it("computes SVG cubic Bezier reference wires for visual and voice refs, skipping dangling IDs", () => {
    const demo = createDemoWorkspaceState();
    const cards = buildAutoCanvasLayout(demo.assets, demo.clips);

    const clipsWithDangling = demo.clips.map((c, idx) =>
      idx === 1 ? { ...c, ref_asset_ids: [...(c.ref_asset_ids || []), "non_existent_asset"] } : c,
    );

    const wires = computeReferenceWires(cards, demo.assets, clipsWithDangling);
    const visualWires = wires.filter((w) => w.kind === "visual");
    const voiceWires = wires.filter((w) => w.kind === "voice");
    const roughCutWires = wires.filter((w) => w.kind === "rough_cut");

    expect(visualWires.length).toBeGreaterThanOrEqual(2);
    expect(voiceWires.length).toBe(1);
    expect(roughCutWires.length).toBe(demo.clips.length);
    for (const wire of wires) {
      expect(wire.path.startsWith("M ")).toBe(true);
      expect(wire.path.includes(" C ")).toBe(true);
      expect(wire.fromCardId).not.toContain("non_existent_asset");
    }
  });

  it("computes a clamped fit-view viewport that centers all cards", () => {
    const demo = createDemoWorkspaceState();
    const cards = buildAutoCanvasLayout(demo.assets, demo.clips);
    const vp = computeFitViewport(cards, 1280, 720);

    expect(vp.zoom).toBeGreaterThanOrEqual(0.25);
    expect(vp.zoom).toBeLessThanOrEqual(2.0);
    expect(Number.isFinite(vp.x)).toBe(true);
    expect(Number.isFinite(vp.y)).toBe(true);
  });

  it("round-trips canvas_layout in storage without leaking it into exported v1.1 manifest", () => {
    const storage = createMemoryStorage();
    const demo = createDemoWorkspaceState();
    demo.canvas_layout = {
      viewport: { x: 45, y: 20, zoom: 0.9 },
      cards: {
        spec: { x: 100, y: 120 },
      },
    };

    saveProjectSnapshot(demo, storage);
    const loaded = loadProjectSnapshot(demo.project_id, storage);
    expect(loaded).not.toBeNull();
    expect(loaded!.canvas_layout?.viewport).toEqual({ x: 45, y: 20, zoom: 0.9 });
    expect(loaded!.canvas_layout?.cards.spec).toEqual({ x: 100, y: 120 });

    const manifest = buildScopedManifest(loaded!, "all");
    expect((manifest as unknown as Record<string, unknown>).canvas_layout).toBeUndefined();
    const lint = lintManifest(manifest);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
  });
});
