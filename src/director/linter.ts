import {
  ACCEL_PRESETS,
  ASSET_TIERS,
  ASSET_TYPES,
  CLIP_TRACKS,
  GENRE_PRESETS,
  HARDWARE_TIERS,
  MULTI_SHOT_WARNING_MIN_FRAMES,
  PDD_ALLOWED_STEPS,
  REF2VA_MAX_REFS,
  SCHEMA_VERSION,
  type HardwareTier,
  type LintIssue,
  type LintResult,
} from "./schema";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const DRIVE_PREFIX_PATTERN = /^[A-Za-z]:/;
const SHOT2_PATTERN = /\[Shot\s*2\]/i;
const SECRET_LEAK_PATTERN = /(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9_-]{16,})/;
const H3_IR_HEADERS = [
  "integrated_multimodal_description:",
  "overall_soundscape:",
  "non_diegetic_music:",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStrictInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

export function isSafeRelativePath(relPath: unknown): relPath is string {
  if (typeof relPath !== "string" || !relPath.trim()) {
    return false;
  }
  if (relPath.startsWith("/") || relPath.startsWith("\\")) {
    return false;
  }
  if (DRIVE_PREFIX_PATTERN.test(relPath)) {
    return false;
  }
  const parts = relPath.replace(/\\/g, "/").split("/").filter(Boolean);
  return !parts.some((part) => part === "..");
}

function pushError(errors: LintIssue[], code: string, path: string, message: string): void {
  errors.push({ severity: "error", code, path, message });
}

function pushWarning(warnings: LintIssue[], code: string, path: string, message: string): void {
  warnings.push({ severity: "warning", code, path, message });
}

function checkEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  code: string,
  path: string,
  errors: LintIssue[],
): value is T {
  if (!isOneOf(value, allowed)) {
    pushError(
      errors,
      code,
      path,
      `${path} must be one of [${allowed.join(", ")}], got ${JSON.stringify(value)}`,
    );
    return false;
  }
  return true;
}

function checkId(value: unknown, code: string, path: string, errors: LintIssue[]): value is string {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) {
    pushError(
      errors,
      code,
      path,
      `${path} must match ^[A-Za-z0-9_-]+$, got ${JSON.stringify(value)}`,
    );
    return false;
  }
  return true;
}

function checkRelPathField(
  value: unknown,
  path: string,
  errors: LintIssue[],
  allowNull = false,
): void {
  if (value === null || value === undefined) {
    if (!allowNull) {
      pushError(errors, "INVALID_REL_PATH", path, `${path} must be a safe non-empty relative path`);
    }
    return;
  }
  if (!isSafeRelativePath(value)) {
    pushError(
      errors,
      "UNSAFE_REL_PATH",
      path,
      `${path} must be a safe relative path without leading '/', drive prefix, or '..', got ${JSON.stringify(value)}`,
    );
  }
}

function validateAssets(
  assets: unknown,
  errors: LintIssue[],
): Map<string, Record<string, unknown>> {
  const assetIndex = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(assets)) {
    pushError(errors, "INVALID_ASSETS", "assets", "assets must be an array");
    return assetIndex;
  }

  assets.forEach((asset, idx) => {
    const prefix = `assets[${idx}]`;
    if (!isRecord(asset)) {
      pushError(errors, "INVALID_ASSET", prefix, `${prefix} must be an object`);
      return;
    }

    const assetId = asset.asset_id;
    if (checkId(assetId, "INVALID_ASSET_ID", `${prefix}.asset_id`, errors)) {
      if (assetIndex.has(assetId)) {
        pushError(errors, "DUPLICATE_ASSET_ID", `${prefix}.asset_id`, `Duplicate asset_id: ${assetId}`);
      } else {
        assetIndex.set(assetId, asset);
      }
    }

    checkEnum(asset.type, ASSET_TYPES, "INVALID_ASSET_TYPE", `${prefix}.type`, errors);
    checkEnum(asset.tier, ASSET_TIERS, "INVALID_ASSET_TIER", `${prefix}.tier`, errors);

    // Note: status is planning snapshot only; browser linter never blocks on status or disk files.
    const label = `${prefix}(${String(assetId ?? "")})`;
    checkRelPathField(asset.output_rel_path, `${label}.output_rel_path`, errors, false);
    if (asset.candidate_prefix !== undefined && asset.candidate_prefix !== null) {
      checkRelPathField(asset.candidate_prefix, `${label}.candidate_prefix`, errors, true);
    }
    for (const pField of ["prompt", "prompt_zh"] as const) {
      const pVal = asset[pField];
      if (typeof pVal === "string" && SECRET_LEAK_PATTERN.test(pVal)) {
        pushError(
          errors,
          "SECRET_LEAK_DETECTED",
          `${label}.${pField}`,
          `${label}.${pField} appears to contain an API key or secret token`,
        );
      }
    }
  });

  return assetIndex;
}

function validateClip(
  clip: unknown,
  idx: number,
  hardwareTier: HardwareTier | null,
  assetIndex: Map<string, Record<string, unknown>>,
  errors: LintIssue[],
  warnings: LintIssue[],
): void {
  const prefix = `clips[${idx}]`;
  if (!isRecord(clip)) {
    pushError(errors, "INVALID_CLIP", prefix, `${prefix} must be an object`);
    return;
  }

  const clipId = clip.clip_id;
  checkId(clipId, "INVALID_CLIP_ID", `${prefix}.clip_id`, errors);
  const label = `${prefix}(${String(clipId ?? "")})`;

  const track = clip.track;
  checkEnum(track, CLIP_TRACKS, "INVALID_TRACK", `${label}.track`, errors);

  for (const dim of ["width", "height"] as const) {
    const val = clip[dim];
    if (!isStrictInt(val) || val < 32 || val % 32 !== 0) {
      pushError(
        errors,
        "INVALID_DIMENSION",
        `${label}.${dim}`,
        `${label}.${dim} must be a positive multiple of 32, got ${JSON.stringify(val)}`,
      );
    }
  }

  const frames = clip.frames;
  if (!isStrictInt(frames) || frames < 22 || (frames - 5) % 17 !== 0) {
    pushError(
      errors,
      "INVALID_FRAMES",
      `${label}.frames`,
      `${label}.frames must be a positive integer >= 22 with (frames - 5) % 17 == 0, got ${JSON.stringify(frames)}`,
    );
  }

  const accelPreset = clip.accel_preset;
  checkEnum(accelPreset, ACCEL_PRESETS, "INVALID_ACCEL_PRESET", `${label}.accel_preset`, errors);

  const sampler = clip.sampler;
  if (typeof sampler !== "string" || !sampler.trim()) {
    pushError(errors, "INVALID_SAMPLER", `${label}.sampler`, `${label}.sampler must be a non-empty string`);
  }

  const steps = clip.steps;
  if (!isStrictInt(steps) || steps < 1) {
    pushError(
      errors,
      "INVALID_STEPS",
      `${label}.steps`,
      `${label}.steps must be a positive integer, got ${JSON.stringify(steps)}`,
    );
  }

  const residualForecast = clip.residual_forecast ?? false;
  if (typeof residualForecast !== "boolean") {
    pushError(
      errors,
      "INVALID_RESIDUAL_FORECAST",
      `${label}.residual_forecast`,
      `${label}.residual_forecast must be a boolean`,
    );
  }

  const prompt = clip.prompt;
  if (typeof prompt !== "string") {
    pushError(errors, "INVALID_PROMPT", `${label}.prompt`, `${label}.prompt must be a string`);
  } else if (
    isStrictInt(frames) &&
    frames >= MULTI_SHOT_WARNING_MIN_FRAMES &&
    SHOT2_PATTERN.test(prompt)
  ) {
    pushWarning(
      warnings,
      "MULTI_SHOT_LONG_CLIP",
      `${label}.frames`,
      `${label}: frames=${frames} (>= ${MULTI_SHOT_WARNING_MIN_FRAMES}) with [Shot 2] multi-shot prompt may degrade stability; consider splitting into single-shot clips`,
    );
  }

  if (accelPreset === "pdd_8step") {
    if (sampler !== "euler") {
      pushError(
        errors,
        "PDD_REQUIRES_EULER",
        `${label}.sampler`,
        `${label}: pdd_8step requires sampler == 'euler', got ${JSON.stringify(sampler)}`,
      );
    }
    if (!isStrictInt(steps) || !(PDD_ALLOWED_STEPS as readonly number[]).includes(steps)) {
      pushError(
        errors,
        "PDD_INVALID_STEPS",
        `${label}.steps`,
        `${label}: pdd_8step requires steps in [${PDD_ALLOWED_STEPS.join(", ")}], got ${JSON.stringify(steps)}`,
      );
    }
    if (residualForecast !== false) {
      pushError(
        errors,
        "PDD_FORBIDS_RESIDUAL_FORECAST",
        `${label}.residual_forecast`,
        `${label}: pdd_8step requires residual_forecast == false`,
      );
    }
  }

  if (hardwareTier === "entry_8g" && accelPreset === "accel_cache_only") {
    pushError(
      errors,
      "ENTRY_8G_FORBIDS_CACHE_ONLY",
      `${label}.accel_preset`,
      `${label}: entry_8g forbids accel_preset == 'accel_cache_only'`,
    );
  }

  validateClipRefs(clip, label, track, hardwareTier, assetIndex, errors);

  checkRelPathField(clip.first_frame_rel_path, `${label}.first_frame_rel_path`, errors, true);
  checkRelPathField(clip.last_frame_rel_path, `${label}.last_frame_rel_path`, errors, true);
  checkRelPathField(clip.previz_rel_path, `${label}.previz_rel_path`, errors, false);
  checkRelPathField(clip.final_rel_path, `${label}.final_rel_path`, errors, false);

  for (const pField of ["prompt", "prompt_zh"] as const) {
    const pVal = clip[pField];
    if (typeof pVal === "string" && SECRET_LEAK_PATTERN.test(pVal)) {
      pushError(
        errors,
        "SECRET_LEAK_DETECTED",
        `${label}.${pField}`,
        `${label}.${pField} appears to contain an API key or secret token`,
      );
    }
  }

  const clipPrompt = clip.prompt;
  if (typeof clipPrompt === "string" && clipPrompt.trim()) {
    const presentHeaders = H3_IR_HEADERS.filter((h) => clipPrompt.includes(h));
    if (presentHeaders.length > 0 && presentHeaders.length < H3_IR_HEADERS.length) {
      const missing = H3_IR_HEADERS.filter((h) => !clipPrompt.includes(h));
      pushError(
        errors,
        "INCOMPLETE_H3_IR_SECTIONS",
        `${label}.prompt`,
        `${label}.prompt uses H3 IR format but is missing required sections: ${missing.join(", ")}`,
      );
    }
  }
}

function validateClipRefs(
  clip: Record<string, unknown>,
  label: string,
  track: unknown,
  hardwareTier: HardwareTier | null,
  assetIndex: Map<string, Record<string, unknown>>,
  errors: LintIssue[],
): void {
  const refAssetIds = clip.ref_asset_ids ?? [];
  if (!Array.isArray(refAssetIds) || !refAssetIds.every((id) => typeof id === "string")) {
    pushError(
      errors,
      "INVALID_REF_ASSET_IDS",
      `${label}.ref_asset_ids`,
      `${label}.ref_asset_ids must be an array of strings`,
    );
  } else {
    if (track === "FL2VA" && refAssetIds.length > 0) {
      pushError(
        errors,
        "FL2VA_FORBIDS_REFS",
        `${label}.ref_asset_ids`,
        `${label}: FL2VA forbids non-empty ref_asset_ids`,
      );
    } else if (track === "Ref2VA" && hardwareTier !== null) {
      const maxRefs = REF2VA_MAX_REFS[hardwareTier];
      if (refAssetIds.length > maxRefs) {
        pushError(
          errors,
          "REF2VA_TOO_MANY_REFS",
          `${label}.ref_asset_ids`,
          `${label}: Ref2VA ref_asset_ids count ${refAssetIds.length} exceeds ${hardwareTier} limit of ${maxRefs}`,
        );
      }
    }

    for (const refId of refAssetIds) {
      const asset = assetIndex.get(refId);
      if (!asset) {
        pushError(
          errors,
          "UNKNOWN_REF_ASSET",
          `${label}.ref_asset_ids`,
          `${label}.ref_asset_ids references unknown asset ${JSON.stringify(refId)}`,
        );
      } else if (asset.type === "voice") {
        pushError(
          errors,
          "VOICE_IN_VISUAL_REFS",
          `${label}.ref_asset_ids`,
          `${label}.ref_asset_ids must not contain voice asset ${JSON.stringify(refId)}; use voice_ref_asset_id instead`,
        );
      }
    }
  }

  const voiceRefId = clip.voice_ref_asset_id;
  if (voiceRefId !== undefined && voiceRefId !== null) {
    if (typeof voiceRefId !== "string") {
      pushError(
        errors,
        "INVALID_VOICE_REF",
        `${label}.voice_ref_asset_id`,
        `${label}.voice_ref_asset_id must be a string or null`,
      );
    } else {
      const asset = assetIndex.get(voiceRefId);
      if (!asset) {
        pushError(
          errors,
          "UNKNOWN_VOICE_REF",
          `${label}.voice_ref_asset_id`,
          `${label}.voice_ref_asset_id references unknown asset ${JSON.stringify(voiceRefId)}`,
        );
      } else if (asset.type !== "voice") {
        pushError(
          errors,
          "NON_VOICE_REF",
          `${label}.voice_ref_asset_id`,
          `${label}.voice_ref_asset_id must reference a voice asset, got ${JSON.stringify(voiceRefId)}`,
        );
      }
    }
  }
}

export function lintManifest(manifest: unknown): LintResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];

  if (!isRecord(manifest)) {
    pushError(errors, "INVALID_ROOT", "", "manifest must be a JSON object");
    return { valid: false, errors, warnings };
  }

  if (manifest.schema_version !== SCHEMA_VERSION) {
    pushError(
      errors,
      "INVALID_SCHEMA_VERSION",
      "schema_version",
      `schema_version must be '${SCHEMA_VERSION}', got ${JSON.stringify(manifest.schema_version)}`,
    );
  }

  checkId(manifest.project_id, "INVALID_PROJECT_ID", "project_id", errors);
  checkEnum(manifest.genre_preset, GENRE_PRESETS, "INVALID_GENRE_PRESET", "genre_preset", errors);

  const hardwareTier = checkEnum(
    manifest.hardware_tier,
    HARDWARE_TIERS,
    "INVALID_HARDWARE_TIER",
    "hardware_tier",
    errors,
  )
    ? manifest.hardware_tier
    : null;

  const assetIndex = validateAssets(manifest.assets, errors);

  if (!Array.isArray(manifest.clips)) {
    pushError(errors, "INVALID_CLIPS", "clips", "clips must be an array");
  } else {
    manifest.clips.forEach((clip, idx) => {
      validateClip(clip, idx, hardwareTier, assetIndex, errors, warnings);
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateManifest(manifest: unknown): string[] {
  return lintManifest(manifest).errors.map((issue) => issue.message);
}
