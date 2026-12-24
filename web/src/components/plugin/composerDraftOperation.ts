import type { PluginUiEntry } from "../../lib/api";
import { isObject, str } from "./slotPayload";

export type ComposerDraftOperation =
  | { kind: "insert-text"; text: string }
  | { kind: "replace-selection"; text: string; captureId?: string }
  | { kind: "set-text"; text: string };

export interface ComposerActionSnapshot {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

interface BrowserVoiceScope {
  pluginId: string;
  actionId: string;
  sessionId: string;
}

interface BrowserVoiceAnchor extends BrowserVoiceScope {
  snapshot: ComposerActionSnapshot;
  expiry: number;
}

const BROWSER_VOICE_ANCHOR_TTL_MS = 10 * 60 * 1000;
const MAX_BROWSER_VOICE_ANCHORS = 128;
const browserVoiceAnchors = new Map<string, BrowserVoiceAnchor>();

export function registerBrowserVoiceAnchor(
  captureId: string,
  scope: BrowserVoiceScope,
  snapshot: ComposerActionSnapshot,
): void {
  removeBrowserVoiceAnchor(captureId);
  for (const oldest of browserVoiceAnchors.keys()) {
    if (browserVoiceAnchors.size < MAX_BROWSER_VOICE_ANCHORS) break;
    removeBrowserVoiceAnchor(oldest);
  }
  const expiry = window.setTimeout(() => browserVoiceAnchors.delete(captureId), BROWSER_VOICE_ANCHOR_TTL_MS);
  browserVoiceAnchors.set(captureId, { ...scope, snapshot, expiry });
}

export function removeBrowserVoiceAnchor(captureId: string): void {
  window.clearTimeout(browserVoiceAnchors.get(captureId)?.expiry);
  browserVoiceAnchors.delete(captureId);
}

export function consumeBrowserVoiceAnchor(captureId: string, scope: BrowserVoiceScope): ComposerActionSnapshot | null {
  const anchor = browserVoiceAnchors.get(captureId);
  if (
    !anchor ||
    anchor.pluginId !== scope.pluginId ||
    anchor.actionId !== scope.actionId ||
    anchor.sessionId !== scope.sessionId
  ) {
    return null;
  }
  removeBrowserVoiceAnchor(captureId);
  return anchor.snapshot;
}

export function composerDraftOperation(entry: PluginUiEntry): { id: string; operation: ComposerDraftOperation } | null {
  const raw = entry.payload.draft_operation;
  if (!isObject(raw)) return null;
  const id = str(raw, "id");
  const text = str(raw, "text");
  const kind = str(raw, "kind");
  if (!id || text === undefined) return null;
  if (kind === "insert-text" || kind === "set-text") {
    return { id, operation: { kind, text } };
  }
  if (kind === "replace-selection") {
    const captureId = str(raw, "capture_id");
    return { id, operation: captureId ? { kind, text, captureId } : { kind, text } };
  }
  return null;
}
