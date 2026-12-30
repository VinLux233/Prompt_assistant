import type { ManifestAsset } from "./schema";
import type { DirectorClip } from "./state";

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CardPosition {
  x: number;
  y: number;
}

export interface CanvasLayoutState {
  viewport: CanvasViewport;
  cards: Record<string, CardPosition>;
}

export interface CanvasWire {
  id: string;
  fromCardId: string;
  toCardId: string;
  path: string;
  kind: "visual" | "voice" | "rough_cut";
}

export const MIN_CANVAS_ZOOM = 0.25;
export const MAX_CANVAS_ZOOM = 2.0;

export const CARD_DIMENSIONS = {
  spec: { width: 290, height: 280 },
  script: { width: 380, height: 340 },
  asset: { width: 280, height: 290 },
  clip: { width: 320, height: 290 },
  rough_cut: { width: 380, height: 340 },
} as const;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, Number(zoom.toFixed(3))));
}

export function buildAutoCanvasLayout(
  assets: ManifestAsset[],
  clips: DirectorClip[],
): Record<string, CardPosition> {
  const cards: Record<string, CardPosition> = {
    spec: { x: 40, y: 60 },
    script: { x: 370, y: 60 },
  };

  const assetStartX = 810;
  const assetCols = assets.length > 4 ? 2 : 1;
  const assetColGap = CARD_DIMENSIONS.asset.width + 32;
  const assetRowGap = CARD_DIMENSIONS.asset.height + 28;

  assets.forEach((asset, idx) => {
    const col = idx % assetCols;
    const row = Math.floor(idx / assetCols);
    cards[`asset:${asset.asset_id}`] = {
      x: assetStartX + col * assetColGap,
      y: 60 + row * assetRowGap,
    };
  });

  const clipStartX = assetStartX + assetCols * assetColGap + 90;
  const clipCols = 2;
  const clipColGap = CARD_DIMENSIONS.clip.width + 32;
  const hasPortraitClips = clips.some((c) => c.height > c.width);
  const clipRowGap = (hasPortraitClips ? 440 : CARD_DIMENSIONS.clip.height) + 32;

  clips.forEach((clip, idx) => {
    const col = idx % clipCols;
    const row = Math.floor(idx / clipCols);
    cards[`clip:${clip.clip_id}`] = {
      x: clipStartX + col * clipColGap,
      y: 60 + row * clipRowGap,
    };
  });

  const roughCutX = clipStartX + Math.min(clipCols, Math.max(1, clips.length)) * clipColGap + 90;
  cards.rough_cut = { x: roughCutX, y: 60 };

  return cards;
}

export function mergeCanvasLayout(
  existing: CanvasLayoutState | undefined,
  assets: ManifestAsset[],
  clips: DirectorClip[],
): CanvasLayoutState {
  const autoCards = buildAutoCanvasLayout(assets, clips);
  const validKeys = new Set(Object.keys(autoCards));
  const mergedCards: Record<string, CardPosition> = {};

  for (const key of validKeys) {
    const prev = existing?.cards?.[key];
    if (prev && Number.isFinite(prev.x) && Number.isFinite(prev.y)) {
      mergedCards[key] = { x: prev.x, y: prev.y };
    } else {
      mergedCards[key] = autoCards[key];
    }
  }

  const viewport: CanvasViewport = existing?.viewport
    ? {
        x: Number.isFinite(existing.viewport.x) ? existing.viewport.x : 24,
        y: Number.isFinite(existing.viewport.y) ? existing.viewport.y : 24,
        zoom: clampZoom(existing.viewport.zoom),
      }
    : { x: 24, y: 24, zoom: 0.75 };

  return {
    viewport,
    cards: mergedCards,
  };
}

function getCardSize(cardId: string): { width: number; height: number } {
  if (cardId === "spec") return CARD_DIMENSIONS.spec;
  if (cardId === "script") return CARD_DIMENSIONS.script;
  if (cardId === "rough_cut") return CARD_DIMENSIONS.rough_cut;
  if (cardId.startsWith("asset:")) return CARD_DIMENSIONS.asset;
  return CARD_DIMENSIONS.clip;
}

export function computeFitViewport(
  cards: Record<string, CardPosition>,
  containerWidth: number,
  containerHeight: number,
  padding = 64,
): CanvasViewport {
  const entries = Object.entries(cards);
  if (entries.length === 0 || containerWidth <= 0 || containerHeight <= 0) {
    return { x: 24, y: 24, zoom: 1 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const [cardId, pos] of entries) {
    const size = getCardSize(cardId);
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + size.width);
    maxY = Math.max(maxY, pos.y + size.height);
  }

  const contentWidth = Math.max(1, maxX - minX);
  const contentHeight = Math.max(1, maxY - minY);
  const availWidth = Math.max(120, containerWidth - padding * 2);
  const availHeight = Math.max(120, containerHeight - padding * 2);

  const zoom = clampZoom(Math.min(availWidth / contentWidth, availHeight / contentHeight, 1.0));
  const x = Math.round((containerWidth - contentWidth * zoom) / 2 - minX * zoom);
  const y = Math.round((containerHeight - contentHeight * zoom) / 2 - minY * zoom);

  return { x, y, zoom };
}

function buildCubicBezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(60, Math.abs(x2 - x1) * 0.45);
  const c1x = Math.round(x1 + dx);
  const c1y = Math.round(y1);
  const c2x = Math.round(x2 - dx);
  const c2y = Math.round(y2);
  return `M ${Math.round(x1)} ${Math.round(y1)} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${Math.round(x2)} ${Math.round(y2)}`;
}

export function computeReferenceWires(
  cards: Record<string, CardPosition>,
  assets: ManifestAsset[],
  clips: DirectorClip[],
): CanvasWire[] {
  const validAssetIds = new Set(assets.map((a) => a.asset_id));
  const wires: CanvasWire[] = [];

  for (const clip of clips) {
    const toCardId = `clip:${clip.clip_id}`;
    const toPos = cards[toCardId];
    if (!toPos) continue;
    const toX = toPos.x;
    const toY = toPos.y + CARD_DIMENSIONS.clip.height * 0.42;

    const seen = new Set<string>();
    for (const refId of clip.ref_asset_ids || []) {
      if (!validAssetIds.has(refId) || seen.has(refId)) continue;
      seen.add(refId);
      const fromCardId = `asset:${refId}`;
      const fromPos = cards[fromCardId];
      if (!fromPos) continue;
      const fromX = fromPos.x + CARD_DIMENSIONS.asset.width;
      const fromY = fromPos.y + CARD_DIMENSIONS.asset.height * 0.42;
      wires.push({
        id: `${fromCardId}->${toCardId}:visual`,
        fromCardId,
        toCardId,
        path: buildCubicBezierPath(fromX, fromY, toX, toY),
        kind: "visual",
      });
    }

    if (clip.voice_ref_asset_id && validAssetIds.has(clip.voice_ref_asset_id)) {
      const fromCardId = `asset:${clip.voice_ref_asset_id}`;
      const fromPos = cards[fromCardId];
      if (fromPos) {
        const fromX = fromPos.x + CARD_DIMENSIONS.asset.width;
        const fromY = fromPos.y + CARD_DIMENSIONS.asset.height * 0.65;
        wires.push({
          id: `${fromCardId}->${toCardId}:voice`,
          fromCardId,
          toCardId,
          path: buildCubicBezierPath(fromX, fromY, toX, toY + 28),
          kind: "voice",
        });
      }
    }

    const roughCutPos = cards.rough_cut;
    if (roughCutPos) {
      const clipOutX = toPos.x + CARD_DIMENSIONS.clip.width;
      const clipOutY = toPos.y + CARD_DIMENSIONS.clip.height * 0.42;
      const rcInX = roughCutPos.x;
      const rcInY = roughCutPos.y + CARD_DIMENSIONS.rough_cut.height * 0.42;
      wires.push({
        id: `${toCardId}->rough_cut:rough_cut`,
        fromCardId: toCardId,
        toCardId: "rough_cut",
        path: buildCubicBezierPath(clipOutX, clipOutY, rcInX, rcInY),
        kind: "rough_cut",
      });
    }
  }

  return wires;
}
