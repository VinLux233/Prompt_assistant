import { isSafeRelativePath, lintManifest } from "./linter";
import type { ManifestExportMode, ProjectManifest } from "./schema";
import {
  getClipsForUnit,
  toProjectManifest,
  type DirectorWorkspaceState,
} from "./state";

export type ExportScope = "active_unit" | "all";

function applyExportMode(
  manifest: ProjectManifest,
  exportMode: ManifestExportMode,
): ProjectManifest {
  if (exportMode === "zh_only") {
    return {
      ...manifest,
      export_mode: "zh_only",
      recommended_comfy_pipeline: "qwen3_direct_or_translate_via_llm",
      assets: manifest.assets.map((asset) => {
        const zh = (asset.prompt_zh || asset.prompt || "").trim();
        const { prompt_zh_dirty: _omit, ...rest } = asset;
        return {
          ...rest,
          prompt: "",
          ...(zh ? { prompt_zh: zh } : {}),
        };
      }),
      clips: manifest.clips.map((clip) => {
        const zh = (clip.prompt_zh || clip.prompt || "").trim();
        const { prompt_zh_dirty: _omit, ...rest } = clip;
        return {
          ...rest,
          prompt: "",
          ...(zh ? { prompt_zh: zh } : {}),
        };
      }),
    };
  }

  return {
    ...manifest,
    export_mode: "bilingual",
  };
}

export function buildScopedManifest(
  state: DirectorWorkspaceState,
  scope: ExportScope = "all",
  exportMode: ManifestExportMode = "bilingual",
): ProjectManifest {
  const full = toProjectManifest(state);
  if (scope === "all") {
    return applyExportMode(full, exportMode);
  }

  const activeUnitId = state.active_unit_id || state.episode_units?.[0]?.unit_id || "EP01";
  const unitClips = getClipsForUnit(state, activeUnitId);
  const unitClipIds = new Set(unitClips.map((c) => c.clip_id));
  const scopedClips = full.clips.filter((c) => unitClipIds.has(c.clip_id));
  const unitMeta = state.episode_units.find((u) => u.unit_id === activeUnitId);

  return applyExportMode(
    {
      ...full,
      title: unitMeta
        ? `${full.title || full.project_id} · ${unitMeta.unit_id} ${unitMeta.title}`
        : full.title,
      clips: scopedClips,
    },
    exportMode,
  );
}

const TEXT_ENCODER = new TextEncoder();

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportManifestJson(manifest: ProjectManifest): string {
  const result = lintManifest(manifest);
  if (!result.valid) {
    const details = result.errors.map((e) => e.message).join("; ");
    throw new Error(`Cannot export invalid manifest: ${details}`);
  }
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function exportScriptMarkdown(manifest: ProjectManifest): string {
  const heading = manifest.title?.trim() || manifest.project_id;
  const lines: string[] = [
    `# ${heading}`,
    "",
    `- **Project ID**: \`${manifest.project_id}\``,
    `- **Schema Version**: \`${manifest.schema_version}\``,
    `- **Genre Preset**: \`${manifest.genre_preset}\``,
    `- **Hardware Tier**: \`${manifest.hardware_tier}\``,
    "",
    "## Assets",
    "",
  ];

  for (const asset of manifest.assets) {
    const displayName = asset.name ? `${asset.name} (\`${asset.asset_id}\`)` : `\`${asset.asset_id}\``;
    lines.push(
      `- **${displayName}** — type: \`${asset.type}\`, tier: \`${asset.tier}\`, path: \`${asset.output_rel_path}\``,
    );
    const assetPromptText = asset.prompt || asset.prompt_zh || "";
    if (assetPromptText) {
      lines.push(`  - Prompt: ${assetPromptText}`);
    }
  }

  lines.push("", "## Shots", "");
  for (const clip of manifest.clips) {
    lines.push(
      `### ${clip.clip_id} (${clip.track})`,
      "",
      `- **Resolution & Frames**: ${clip.width}x${clip.height}, ${clip.frames} frames`,
      `- **Sampling**: accel=\`${clip.accel_preset}\`, sampler=\`${clip.sampler}\`, steps=${clip.steps}, residual_forecast=${Boolean(clip.residual_forecast)}`,
      `- **Previz Output**: \`${clip.previz_rel_path}\``,
      `- **Final Output**: \`${clip.final_rel_path}\``,
      `- **Prompt**: ${clip.prompt || clip.prompt_zh || ""}`,
      "",
    );
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function exportShotsCsv(manifest: ProjectManifest): string {
  const headers = [
    "clip_id",
    "track",
    "width",
    "height",
    "frames",
    "accel_preset",
    "sampler",
    "steps",
    "residual_forecast",
    "ref_asset_ids",
    "voice_ref_asset_id",
    "previz_rel_path",
    "final_rel_path",
    "prompt",
  ];

  const rows = manifest.clips.map((clip) =>
    [
      clip.clip_id,
      clip.track,
      clip.width,
      clip.height,
      clip.frames,
      clip.accel_preset,
      clip.sampler,
      clip.steps,
      Boolean(clip.residual_forecast),
      (clip.ref_asset_ids ?? []).join("|"),
      clip.voice_ref_asset_id ?? "",
      clip.previz_rel_path,
      clip.final_rel_path,
      clip.prompt || clip.prompt_zh || "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return `${[headers.join(","), ...rows].join("\n")}\n`;
}

export function buildExportZipEntries(manifest: ProjectManifest): Record<string, string> {
  const manifestJson = exportManifestJson(manifest);
  const scriptMd = exportScriptMarkdown(manifest);
  const shotsCsv = exportShotsCsv(manifest);
  const entries: Record<string, string> = {
    "project_manifest.json": manifestJson,
    "script.md": scriptMd,
    "shots.csv": shotsCsv,
  };

  for (const entryPath of Object.keys(entries)) {
    if (!isSafeRelativePath(entryPath)) {
      throw new Error(`Unsafe ZIP entry path: ${entryPath}`);
    }
  }
  return entries;
}

export function createZipArchive(entries: Record<string, string | Uint8Array>): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let localOffset = 0;
  let entryCount = 0;

  for (const [entryName, rawContent] of Object.entries(entries)) {
    if (!isSafeRelativePath(entryName)) {
      throw new Error(`Unsafe ZIP entry path: ${entryName}`);
    }
    const nameBytes = TEXT_ENCODER.encode(entryName.replace(/\\/g, "/"));
    const dataBytes =
      typeof rawContent === "string" ? TEXT_ENCODER.encode(rawContent) : rawContent;
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression method: store
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // store
    cv.setUint16(12, 0, true); // mod time
    cv.setUint16(14, 0, true); // mod date
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number start
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, localOffset, true); // local header offset
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    localOffset += localHeader.length + dataBytes.length;
    entryCount += 1;
  }

  const centralSize = centralChunks.reduce((acc, chunk) => acc + chunk.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true); // disk number
  ev.setUint16(6, 0, true); // central dir start disk
  ev.setUint16(8, entryCount, true);
  ev.setUint16(10, entryCount, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  ev.setUint16(20, 0, true); // comment length

  const totalLength = localOffset + centralSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of [...localChunks, ...centralChunks, eocd]) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

export function exportProjectZip(manifest: ProjectManifest): Uint8Array {
  const entries = buildExportZipEntries(manifest);
  return createZipArchive(entries);
}
