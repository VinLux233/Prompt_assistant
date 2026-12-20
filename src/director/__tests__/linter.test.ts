import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildExportZipEntries,
  exportManifestJson,
  exportProjectZip,
  exportScriptMarkdown,
  exportShotsCsv,
} from "../exporter";
import { isSafeRelativePath, lintManifest, validateManifest } from "../linter";
import type { ProjectManifest } from "../schema";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SHARED_FIXTURES_DIR =
  process.env.H3_KIT_FIXTURES_DIR ||
  resolve(__dirname, "../../../../../../Gemini/PromptAssistant_H3_Kit/tests/fixtures");

function loadFixture(name: string): any {
  const fullPath = resolve(SHARED_FIXTURES_DIR, name);
  return JSON.parse(readFileSync(fullPath, "utf-8"));
}

function readZipEntryNames(zipBytes: Uint8Array): string[] {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder("utf-8");
  const names: string[] = [];
  let offset = 0;
  while (offset + 4 <= zipBytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) {
      break;
    }
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    names.push(decoder.decode(zipBytes.subarray(nameStart, nameStart + nameLen)));
    offset = nameStart + nameLen + extraLen + compSize;
  }
  return names;
}

describe("Shared H3 Kit Fixtures (00..08)", () => {
  it("00_valid_minimal.json passes with zero errors and zero warnings", () => {
    const manifest = loadFixture("00_valid_minimal.json");
    const result = lintManifest(manifest);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(validateManifest(manifest)).toEqual([]);
  });

  it("01_invalid_width_not_mult32.json fails width % 32 check", () => {
    const manifest = loadFixture("01_invalid_width_not_mult32.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("width"))).toBe(true);
  });

  it("02_invalid_frames_not_17k5.json fails (frames - 5) % 17 == 0 check", () => {
    const manifest = loadFixture("02_invalid_frames_not_17k5.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("frames"))).toBe(true);
  });

  it("03_invalid_fl2va_with_refs.json fails FL2VA non-empty ref_asset_ids check", () => {
    const manifest = loadFixture("03_invalid_fl2va_with_refs.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("FL2VA") && e.includes("ref_asset_ids"))).toBe(true);
  });

  it("04_invalid_ref2va_too_many_refs.json fails entry_8g max 3 refs check", () => {
    const manifest = loadFixture("04_invalid_ref2va_too_many_refs.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("ref_asset_ids") && e.includes("3"))).toBe(true);
  });

  it("05_invalid_pdd_not_euler.json catches sampler, steps, and residual_forecast violations", () => {
    const manifest = loadFixture("05_invalid_pdd_not_euler.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("sampler") && e.includes("euler"))).toBe(true);
    expect(errors.some((e) => e.includes("steps"))).toBe(true);
    expect(errors.some((e) => e.includes("residual_forecast"))).toBe(true);
  });

  it("06_invalid_path_traversal.json blocks .. traversal and drive-letter absolute path", () => {
    const manifest = loadFixture("06_invalid_path_traversal.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("output_rel_path"))).toBe(true);
    expect(errors.some((e) => e.includes("previz_rel_path"))).toBe(true);
  });

  it("07_invalid_missing_asset_file.json passes browser-side structural lint (status ignored; disk truth deferred to ComfyUI)", () => {
    const manifest = loadFixture("07_invalid_missing_asset_file.json");
    expect(manifest.assets[0].status).toBe("approved");
    const result = lintManifest(manifest);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("08_invalid_schema_version.json fails schema_version check", () => {
    const manifest = loadFixture("08_invalid_schema_version.json");
    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("schema_version"))).toBe(true);
  });
});

describe("Additional Linter Rules & Warnings", () => {
  it("emits yellow warning when frames >= 141 and prompt contains [Shot 2]", () => {
    const manifest = loadFixture("00_valid_minimal.json");
    // 17 * 8 + 5 = 141
    manifest.clips[0].frames = 141;
    manifest.clips[0].prompt = "[Shot 1] Wide shot [Shot 2] Close-up on tea canister";

    const result = lintManifest(manifest);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings.length).toBeGreaterThanOrEqual(1);
    expect(result.warnings[0].severity).toBe("warning");
    expect(result.warnings[0].message).toContain("141");
  });

  it("blocks entry_8g with accel_cache_only", () => {
    const manifest = loadFixture("00_valid_minimal.json");
    manifest.hardware_tier = "entry_8g";
    manifest.clips[1].accel_preset = "accel_cache_only";

    const errors = validateManifest(manifest);
    expect(errors.some((e) => e.includes("entry_8g") && e.includes("accel_cache_only"))).toBe(true);
  });

  it("enforces Ref2VA max 9 refs on flagship_24g and balanced_16g", () => {
    for (const tier of ["flagship_24g", "balanced_16g"] as const) {
      const manifest = loadFixture("00_valid_minimal.json");
      manifest.hardware_tier = tier;
      manifest.assets = Array.from({ length: 10 }, (_, i) => ({
        asset_id: `a${i}`,
        type: "prop",
        tier: "hero",
        output_rel_path: `01_assets/a${i}.png`,
      }));
      manifest.clips = [
        {
          ...manifest.clips[1],
          voice_ref_asset_id: null,
          ref_asset_ids: Array.from({ length: 9 }, (_, i) => `a${i}`),
        },
      ];
      expect(validateManifest(manifest)).toEqual([]);

      manifest.clips[0].ref_asset_ids = Array.from({ length: 10 }, (_, i) => `a${i}`);
      const errors = validateManifest(manifest);
      expect(errors.some((e) => e.includes("ref_asset_ids") && e.includes("9"))).toBe(true);
    }
  });

  it("blocks unsafe relative paths", () => {
    expect(isSafeRelativePath("01_assets/prod_tea_can.png")).toBe(true);
    expect(isSafeRelativePath("/etc/passwd")).toBe(false);
    expect(isSafeRelativePath("\\Windows\\cmd.exe")).toBe(false);
    expect(isSafeRelativePath("C:/secret/a.png")).toBe(false);
    expect(isSafeRelativePath("D:\\AI_Projects\\a.png")).toBe(false);
    expect(isSafeRelativePath("../escape.png")).toBe(false);
    expect(isSafeRelativePath("01_assets/../../escape.png")).toBe(false);
    expect(isSafeRelativePath("")).toBe(false);
  });
});

describe("Exporter (JSON, Markdown, CSV, ZIP)", () => {
  it("exports valid project_manifest.json, script.md, shots.csv, and readable ZIP with safe relative paths", () => {
    const manifest: ProjectManifest = loadFixture("00_valid_minimal.json");

    const jsonText = exportManifestJson(manifest);
    expect(JSON.parse(jsonText).schema_version).toBe("1.1");

    const scriptMd = exportScriptMarkdown(manifest);
    expect(scriptMd).toContain("tea_tvc_demo");
    expect(scriptMd).toContain("SH010_C01");
    expect(scriptMd).toContain("SH020_C01");

    const shotsCsv = exportShotsCsv(manifest);
    const lines = shotsCsv.trim().split(/\r?\n/);
    expect(lines.length).toBe(3); // header + 2 clips
    expect(lines[0]).toContain("clip_id");
    expect(lines[1]).toContain("SH010_C01");
    expect(lines[2]).toContain("SH020_C01");

    const entries = buildExportZipEntries(manifest);
    expect(Object.keys(entries).sort()).toEqual([
      "project_manifest.json",
      "script.md",
      "shots.csv",
    ]);
    for (const entryPath of Object.keys(entries)) {
      expect(isSafeRelativePath(entryPath)).toBe(true);
    }

    const zipBytes = exportProjectZip(manifest);
    // PKZIP local file header signature PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    const names = readZipEntryNames(zipBytes);
    expect(names.sort()).toEqual(["project_manifest.json", "script.md", "shots.csv"]);
  });

  it("refuses to export an invalid manifest", () => {
    const invalid = loadFixture("01_invalid_width_not_mult32.json");
    expect(() => exportManifestJson(invalid)).toThrow(/width/);
    expect(() => exportProjectZip(invalid)).toThrow(/width/);
  });
});
