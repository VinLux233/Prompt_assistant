import type { EpisodeUnit } from "./state";

export type UnitProgressStatus = "ready" | "scripted" | "empty";

export function getAdjacentUnitId(
  units: readonly EpisodeUnit[],
  activeUnitId: string | null | undefined,
  delta: -1 | 1,
): string | null {
  if (!units || units.length === 0 || !activeUnitId) return null;
  const idx = units.findIndex((u) => u.unit_id === activeUnitId);
  if (idx < 0) return null;
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= units.length) return null;
  return units[nextIdx].unit_id;
}

export function filterEpisodeUnits(
  units: readonly EpisodeUnit[],
  query: string,
): EpisodeUnit[] {
  const q = (query || "").trim().toLowerCase();
  if (!q) return [...units];
  return units.filter(
    (u) =>
      u.unit_id.toLowerCase().includes(q) ||
      (u.title || "").toLowerCase().includes(q),
  );
}

export function getUnitProgressStatus(
  sceneCount: number,
  clipCount: number,
): UnitProgressStatus {
  if (sceneCount <= 0) return "empty";
  return clipCount > 0 ? "ready" : "scripted";
}
