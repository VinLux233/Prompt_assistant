import { describe, expect, it } from "vitest";

import {
  filterEpisodeUnits,
  getAdjacentUnitId,
  getUnitProgressStatus,
} from "../episodeNav";
import type { EpisodeUnit } from "../state";

const SAMPLE_UNITS: EpisodeUnit[] = [
  { unit_id: "EP01", title: "坠入熔光", summary: "开场危机" },
  { unit_id: "EP04", title: "点火突围", summary: "中段高潮" },
  { unit_id: "EP08", title: "暗纹真相", summary: "揭露内鬼" },
  { unit_id: "EP10", title: "终局反转", summary: "大结局" },
];

describe("episodeNav pure helpers (TDD)", () => {
  it("getAdjacentUnitId navigates prev/next and safely returns null at boundaries", () => {
    expect(getAdjacentUnitId(SAMPLE_UNITS, "EP01", -1)).toBeNull();
    expect(getAdjacentUnitId(SAMPLE_UNITS, "EP01", 1)).toBe("EP04");
    expect(getAdjacentUnitId(SAMPLE_UNITS, "EP04", -1)).toBe("EP01");
    expect(getAdjacentUnitId(SAMPLE_UNITS, "EP04", 1)).toBe("EP08");
    expect(getAdjacentUnitId(SAMPLE_UNITS, "EP10", 1)).toBeNull();
    expect(getAdjacentUnitId(SAMPLE_UNITS, "EP10", -1)).toBe("EP08");
    expect(getAdjacentUnitId([], "EP01", 1)).toBeNull();
    expect(getAdjacentUnitId(SAMPLE_UNITS, null, 1)).toBeNull();
  });

  it("filterEpisodeUnits returns all on empty query and matches unit_id or title case-insensitively", () => {
    expect(filterEpisodeUnits(SAMPLE_UNITS, "")).toEqual(SAMPLE_UNITS);
    expect(filterEpisodeUnits(SAMPLE_UNITS, "   ")).toEqual(SAMPLE_UNITS);

    expect(filterEpisodeUnits(SAMPLE_UNITS, "ep08").map((u) => u.unit_id)).toEqual(["EP08"]);
    expect(filterEpisodeUnits(SAMPLE_UNITS, "08").map((u) => u.unit_id)).toEqual(["EP08"]);
    expect(filterEpisodeUnits(SAMPLE_UNITS, "点火").map((u) => u.unit_id)).toEqual(["EP04"]);
    expect(filterEpisodeUnits(SAMPLE_UNITS, "不存在的集")).toEqual([]);
  });

  it("getUnitProgressStatus returns ready / scripted / empty accurately", () => {
    expect(getUnitProgressStatus(4, 25)).toBe("ready");
    expect(getUnitProgressStatus(3, 0)).toBe("scripted");
    expect(getUnitProgressStatus(0, 0)).toBe("empty");
    expect(getUnitProgressStatus(0, 5)).toBe("empty");
  });
});
