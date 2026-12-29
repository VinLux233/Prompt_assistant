export const SCHEMA_VERSION = "1.1" as const;

export const GENRE_PRESETS = [
  "film",
  "tv_series",
  "commercial_tvc",
  "commercial_ecom",
  "short_drama",
] as const;

export const HARDWARE_TIERS = [
  "flagship_24g",
  "balanced_16g",
  "entry_8g",
] as const;

export const ASSET_TYPES = [
  "character",
  "scene",
  "prop",
  "voice",
] as const;

export const ASSET_TIERS = ["hero", "transient"] as const;

export const ASSET_STATUSES = [
  "pending",
  "approved",
  "needs_update",
] as const;

export const CLIP_TRACKS = ["FL2VA", "Ref2VA"] as const;

export const ACCEL_PRESETS = [
  "none",
  "pdd_8step",
  "turbo_8step",
  "turbo_4step",
  "accel_balanced",
  "accel_max",
  "accel_cache_only",
] as const;

export const RENDER_STAGES = ["previz", "final"] as const;

export const PDD_ALLOWED_STEPS = [4, 6, 8] as const;

export const MULTI_SHOT_WARNING_MIN_FRAMES = 141;

export type GenrePreset = (typeof GENRE_PRESETS)[number];
export type HardwareTier = (typeof HARDWARE_TIERS)[number];
export type AssetType = (typeof ASSET_TYPES)[number];
export type AssetTier = (typeof ASSET_TIERS)[number];
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export type ClipTrack = (typeof CLIP_TRACKS)[number];
export type AccelPreset = (typeof ACCEL_PRESETS)[number];
export type RenderStage = (typeof RENDER_STAGES)[number];
export type ManifestExportMode = "bilingual" | "zh_only";

export const REF2VA_MAX_REFS: Readonly<Record<HardwareTier, number>> = {
  flagship_24g: 9,
  balanced_16g: 9,
  entry_8g: 3,
};

export interface ManifestAsset {
  asset_id: string;
  name?: string;
  type: AssetType;
  tier: AssetTier;
  status?: AssetStatus;
  prompt?: string;
  prompt_zh?: string;
  prompt_zh_dirty?: boolean;
  output_rel_path: string;
  candidate_prefix?: string;
  [key: string]: unknown;
}

export interface ManifestClip {
  clip_id: string;
  track: ClipTrack;
  chain_from_prev?: boolean;
  width: number;
  height: number;
  frames: number;
  accel_preset: AccelPreset;
  sampler: string;
  steps: number;
  residual_forecast?: boolean;
  ref_asset_ids?: string[];
  voice_ref_asset_id?: string | null;
  first_frame_rel_path?: string | null;
  last_frame_rel_path?: string | null;
  previz_rel_path: string;
  final_rel_path: string;
  final_override?: Record<string, unknown>;
  prompt: string;
  prompt_zh?: string;
  narration_zh?: string;
  prompt_zh_dirty?: boolean;
  [key: string]: unknown;
}

export interface ProjectManifest {
  schema_version: typeof SCHEMA_VERSION;
  project_id: string;
  title?: string;
  genre_preset: GenrePreset;
  hardware_tier: HardwareTier;
  export_mode?: ManifestExportMode;
  recommended_comfy_pipeline?: string;
  assets: ManifestAsset[];
  clips: ManifestClip[];
  [key: string]: unknown;
}

export type LintSeverity = "error" | "warning";

export interface LintIssue {
  severity: LintSeverity;
  code: string;
  path: string;
  message: string;
}

export interface LintResult {
  valid: boolean;
  errors: LintIssue[];
  warnings: LintIssue[];
}
