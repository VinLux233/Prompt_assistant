import type { DirectorWorkspaceState } from "./state";

export interface BridgePromptPayload {
  prompt: string;
  source: string;
  timestamp: string;
}

export type RefineTargetType = "asset" | "clip";

export interface RefineSession {
  targetType: RefineTargetType;
  targetId: string;
  label: string;
  promptText: string;
  timestamp: string;
}

export interface CommittedRefinePayload {
  targetType: RefineTargetType;
  targetId: string;
  label: string;
  refinedPrompt: string;
  timestamp: string;
}

type BridgeListener = (payload: BridgePromptPayload | null) => void;
type RefineListener = (session: RefineSession | null) => void;
type CommittedRefineListener = (payload: CommittedRefinePayload | null) => void;

let pendingPayload: BridgePromptPayload | null = null;
let activeRefineSession: RefineSession | null = null;
let pendingCommittedRefine: CommittedRefinePayload | null = null;

const listeners = new Set<BridgeListener>();
const refineListeners = new Set<RefineListener>();
const committedListeners = new Set<CommittedRefineListener>();

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener(pendingPayload);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

function notifyRefineListeners(): void {
  for (const listener of refineListeners) {
    try {
      listener(activeRefineSession);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

function notifyCommittedListeners(): void {
  for (const listener of committedListeners) {
    try {
      listener(pendingCommittedRefine);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

export function sendPromptToDirector(
  rawPrompt: string,
  source = "提示词助手",
): BridgePromptPayload | null {
  const trimmed = String(rawPrompt || "").trim();
  if (!trimmed) return null;
  pendingPayload = {
    prompt: trimmed,
    source,
    timestamp: new Date().toISOString(),
  };
  notifyListeners();
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent("director-open-with-prompt", { detail: pendingPayload }));
  }
  return pendingPayload;
}

export function getPendingBridgePrompt(): BridgePromptPayload | null {
  return pendingPayload;
}

export function consumePendingBridgePrompt(): BridgePromptPayload | null {
  const current = pendingPayload;
  pendingPayload = null;
  notifyListeners();
  return current;
}

export function clearPendingBridgePrompt(): void {
  pendingPayload = null;
  notifyListeners();
}

export function subscribeBridgePrompt(listener: BridgeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function startRefineFromDirector(input: {
  targetType: RefineTargetType;
  targetId: string;
  label: string;
  promptText: string;
}): RefineSession {
  activeRefineSession = {
    targetType: input.targetType,
    targetId: input.targetId,
    label: input.label || input.targetId,
    promptText: String(input.promptText || ""),
    timestamp: new Date().toISOString(),
  };
  notifyRefineListeners();
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(
      new CustomEvent("director-open-assistant-refine", { detail: activeRefineSession }),
    );
  }
  return activeRefineSession;
}

export function getActiveRefineSession(): RefineSession | null {
  return activeRefineSession;
}

export function cancelRefineSession(): void {
  activeRefineSession = null;
  notifyRefineListeners();
}

export function subscribeRefineSession(listener: RefineListener): () => void {
  refineListeners.add(listener);
  return () => {
    refineListeners.delete(listener);
  };
}

export function commitRefineBackToDirector(newPrompt: string): CommittedRefinePayload | null {
  if (!activeRefineSession) return null;
  const cleaned = String(newPrompt || "").trim();
  if (!cleaned) return null;

  pendingCommittedRefine = {
    targetType: activeRefineSession.targetType,
    targetId: activeRefineSession.targetId,
    label: activeRefineSession.label,
    refinedPrompt: cleaned,
    timestamp: new Date().toISOString(),
  };
  activeRefineSession = null;
  notifyRefineListeners();
  notifyCommittedListeners();

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(
      new CustomEvent("director-commit-refine", { detail: pendingCommittedRefine }),
    );
  }
  return pendingCommittedRefine;
}

export function getCommittedRefine(): CommittedRefinePayload | null {
  return pendingCommittedRefine;
}

export function consumeCommittedRefine(): CommittedRefinePayload | null {
  const current = pendingCommittedRefine;
  pendingCommittedRefine = null;
  notifyCommittedListeners();
  return current;
}

export function subscribeCommittedRefine(listener: CommittedRefineListener): () => void {
  committedListeners.add(listener);
  return () => {
    committedListeners.delete(listener);
  };
}

export function applyCommittedRefineToState(
  state: DirectorWorkspaceState,
  payload: CommittedRefinePayload,
): boolean {
  if (payload.targetType === "asset") {
    const target = state.assets.find((a) => a.asset_id === payload.targetId);
    if (!target) return false;
    target.prompt = payload.refinedPrompt;
    return true;
  }
  const clip = state.clips.find((c) => c.clip_id === payload.targetId);
  if (!clip) return false;
  clip.prompt = payload.refinedPrompt;
  return true;
}

export interface ConceptBridgePayload {
  promptZh: string;
  promptEn: string;
  negativePromptZh?: string;
  negativePromptEn?: string;
  source: string;
  timestamp: string;
}

type ConceptBridgeListener = (payload: ConceptBridgePayload | null) => void;
let pendingConceptPrompt: ConceptBridgePayload | null = null;
const conceptListeners = new Set<ConceptBridgeListener>();

function notifyConceptListeners(): void {
  for (const listener of conceptListeners) {
    try {
      listener(pendingConceptPrompt);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

export function sendPromptToConceptStudio(input: {
  promptZh?: string;
  promptEn?: string;
  negativePromptZh?: string;
  negativePromptEn?: string;
  source?: string;
}): ConceptBridgePayload | null {
  const promptZh = String(input.promptZh || "").trim();
  const promptEn = String(input.promptEn || "").trim();
  const negativePromptZh = String(input.negativePromptZh || "").trim();
  const negativePromptEn = String(input.negativePromptEn || "").trim();
  if (!promptZh && !promptEn) return null;
  pendingConceptPrompt = {
    promptZh,
    promptEn,
    negativePromptZh,
    negativePromptEn,
    source: input.source || "词库助手",
    timestamp: new Date().toISOString(),
  };
  notifyConceptListeners();
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(
      new CustomEvent("concept-open-with-prompt", { detail: pendingConceptPrompt }),
    );
  }
  return pendingConceptPrompt;
}

export function getPendingConceptPrompt(): ConceptBridgePayload | null {
  return pendingConceptPrompt;
}

export function consumePendingConceptPrompt(): ConceptBridgePayload | null {
  const current = pendingConceptPrompt;
  pendingConceptPrompt = null;
  notifyConceptListeners();
  return current;
}

export function subscribeConceptPrompt(listener: ConceptBridgeListener): () => void {
  conceptListeners.add(listener);
  return () => {
    conceptListeners.delete(listener);
  };
}

export interface AssetWorkshopSession {
  projectId: string;
  projectTitle: string;
  projectRoot: string;
  assetId: string;
  assetName: string;
  assetType: "character" | "scene" | "prop" | "voice";
  promptZh: string;
  promptEn: string;
  timestamp: string;
}

type AssetWorkshopListener = (session: AssetWorkshopSession | null) => void;
let activeAssetWorkshopSession: AssetWorkshopSession | null = null;
const assetWorkshopListeners = new Set<AssetWorkshopListener>();

function notifyAssetWorkshopListeners(): void {
  for (const listener of assetWorkshopListeners) {
    try {
      listener(activeAssetWorkshopSession);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

export function startAssetWorkshopSession(
  input: Omit<AssetWorkshopSession, "timestamp">,
  targetTab: "assistant" | "concept" = "concept",
): AssetWorkshopSession {
  activeAssetWorkshopSession = {
    ...input,
    promptZh: String(input.promptZh || "").trim(),
    promptEn: String(input.promptEn || "").trim(),
    timestamp: new Date().toISOString(),
  };
  notifyAssetWorkshopListeners();

  if (targetTab === "concept" && (activeAssetWorkshopSession.promptZh || activeAssetWorkshopSession.promptEn)) {
    pendingConceptPrompt = {
      promptZh: activeAssetWorkshopSession.promptZh,
      promptEn: activeAssetWorkshopSession.promptEn,
      source: `导演资产 · ${activeAssetWorkshopSession.assetName || activeAssetWorkshopSession.assetId}`,
      timestamp: activeAssetWorkshopSession.timestamp,
    };
    notifyConceptListeners();
  }

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent("app-switch-mode", { detail: { mode: targetTab } }));
  }
  return activeAssetWorkshopSession;
}

export function getAssetWorkshopSession(): AssetWorkshopSession | null {
  return activeAssetWorkshopSession;
}

export function clearAssetWorkshopSession(): void {
  activeAssetWorkshopSession = null;
  notifyAssetWorkshopListeners();
}

export function subscribeAssetWorkshopSession(listener: AssetWorkshopListener): () => void {
  assetWorkshopListeners.add(listener);
  return () => {
    assetWorkshopListeners.delete(listener);
  };
}

export function requestOpenCanvasBoard(): void {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent("app-switch-mode", { detail: { mode: "canvas" } }));
  }
}
