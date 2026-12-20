export interface BridgePromptPayload {
  prompt: string;
  source: string;
  timestamp: string;
}

type BridgeListener = (payload: BridgePromptPayload | null) => void;

let pendingPayload: BridgePromptPayload | null = null;
const listeners = new Set<BridgeListener>();

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener(pendingPayload);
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
