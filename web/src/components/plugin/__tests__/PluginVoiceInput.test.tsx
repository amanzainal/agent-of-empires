// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PluginUiEntry } from "../../../lib/api";
import { PluginComposerActions } from "../PluginSlots";
import {
  consumeBrowserVoiceAnchor,
  registerBrowserVoiceAnchor,
  removeBrowserVoiceAnchor,
} from "../composerDraftOperation";

const { entriesRef, pokeMock, actionMock, uploadMock } = vi.hoisted(() => ({
  entriesRef: { current: [] as PluginUiEntry[] },
  pokeMock: vi.fn(),
  actionMock: vi.fn(),
  uploadMock: vi.fn(),
}));
vi.mock("../../../lib/pluginUiContext", () => ({
  usePluginUiEntries: () => entriesRef.current,
  usePluginUiPoke: () => pokeMock,
}));
vi.mock("../../../lib/api", () => ({
  BROWSER_VOICE_MAX_AUDIO_BYTES: 8 * 1024 * 1024,
  BROWSER_VOICE_MAX_DURATION_MS: 120_000,
  invokePluginAction: actionMock,
  invokePluginBrowserVoiceInput: uploadMock,
}));

class MockMediaRecorder {
  static instances: MockMediaRecorder[] = [];
  static isTypeSupported = () => true;
  static startError = false;
  static stopError = false;

  state: RecordingState = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onstop: (() => void) | null = null;

  constructor() {
    MockMediaRecorder.instances.push(this);
  }

  start() {
    if (MockMediaRecorder.startError) throw new DOMException("start failed", "NotReadableError");
    this.state = "recording";
  }

  stop() {
    if (MockMediaRecorder.stopError) throw new DOMException("stop failed", "InvalidStateError");
    this.finishFromSource();
  }

  finishFromSource() {
    this.state = "inactive";
    this.emit(new Blob(["abc"], { type: "audio/webm" }));
    this.onstop?.();
  }

  emit(data: Blob) {
    this.ondataavailable?.({ data } as BlobEvent);
  }
}

const VOICE = { label: "Voice", method: "voice.transcribe", icon: "mic", browser_action: { kind: "voice-input" } };
const scope = { pluginId: "acme.voice", actionId: "dictate", sessionId: "s1" };
const entry = (payload: Record<string, unknown> = VOICE, session_id = "s1"): PluginUiEntry => ({
  plugin_id: "acme.voice",
  slot: "composer-action",
  id: "dictate",
  session_id,
  payload,
});
const draft = { text: "private draft", selectionStart: 1, selectionEnd: 3 };
const getSnapshot = vi.fn(() => draft);
const view = (sessionId = "s1") => <PluginComposerActions sessionId={sessionId} getSnapshot={getSnapshot} />;
const button = () => screen.getByTestId("plugin-composer-action");
const phase = () => button().getAttribute("data-voice-phase");
const captureId = () => uploadMock.mock.calls.at(-1)![3] as string;

function microphone(getUserMedia: () => Promise<unknown>) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
}

function stream() {
  const stop = vi.fn();
  return { stop, media: { getTracks: () => [{ stop }] } as unknown as MediaStream };
}

async function record() {
  fireEvent.click(button());
  await waitFor(() => expect(phase()).toBe("recording"));
}

beforeEach(() => {
  entriesRef.current = [entry()];
  getSnapshot.mockClear();
  pokeMock.mockReset();
  actionMock.mockReset();
  uploadMock.mockReset();
  uploadMock.mockResolvedValue({ kind: "ok" });
  MockMediaRecorder.instances = [];
  MockMediaRecorder.startError = false;
  MockMediaRecorder.stopError = false;
  vi.stubGlobal("MediaRecorder", MockMediaRecorder);
  microphone(async () => stream().media);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("browser voice input", () => {
  it("records audio and uploads it without the draft", async () => {
    render(view());
    expect(button().getAttribute("aria-pressed")).toBe("false");
    await record();
    expect(button().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button());

    await waitFor(() => expect(phase()).toBe("idle"));
    const [pluginId, method, sessionId, , audio, durationMs, signal] = uploadMock.mock.calls[0]!;
    expect([pluginId, method, sessionId]).toEqual(["acme.voice", "voice.transcribe", "s1"]);
    expect(audio).toBeInstanceOf(Blob);
    expect(durationMs).toBeGreaterThan(0);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(JSON.stringify(uploadMock.mock.calls[0])).not.toContain("private draft");
    expect(actionMock).not.toHaveBeenCalled();
    expect(pokeMock).toHaveBeenCalled();
    expect(consumeBrowserVoiceAnchor(captureId(), scope)).toEqual(draft);
  });

  it("cancels a pending permission request without letting a stale stream replace a restart", async () => {
    const [stale, active] = [stream(), stream()];
    const grants: ((media: MediaStream) => void)[] = [];
    microphone(() => new Promise((resolve) => grants.push(resolve)));
    render(view());

    fireEvent.click(button());
    expect(phase()).toBe("starting");
    fireEvent.click(button());
    expect(phase()).toBe("idle");
    fireEvent.click(button());
    grants[1]!(active.media);
    await waitFor(() => expect(phase()).toBe("recording"));

    grants[0]!(stale.media);
    await waitFor(() => expect(stale.stop).toHaveBeenCalledTimes(1));
    expect(MockMediaRecorder.instances).toHaveLength(1);
    expect(active.stop).not.toHaveBeenCalled();
  });

  it("shows permission denial and upload failures", async () => {
    microphone(() => Promise.reject(new DOMException("denied", "NotAllowedError")));
    render(view());
    fireEvent.click(button());
    await waitFor(() => expect(button().textContent).toContain("Microphone blocked"));
    expect(button().title).toContain("denied");

    microphone(async () => stream().media);
    uploadMock.mockResolvedValueOnce({ kind: "error", message: "Transcription service unavailable." });
    await record();
    fireEvent.click(button());
    await waitFor(() => expect(button().textContent).toContain("Transcription failed"));
    expect(button().title).toContain("service unavailable");
    expect(consumeBrowserVoiceAnchor(captureId(), scope)).toBeNull();
  });

  it.each([
    { name: "start throws", arrange: () => (MockMediaRecorder.startError = true), label: "Recording failed" },
    { name: "stop throws", arrange: () => (MockMediaRecorder.stopError = true), label: "Recording failed" },
    { name: "audio passes the cap", arrange: () => {}, label: "Recording too large", oversize: true },
  ])("fails visibly and releases the microphone when $name", async ({ arrange, label, oversize }) => {
    const { stop, media } = stream();
    microphone(async () => media);
    arrange();
    render(view());
    fireEvent.click(button());
    await waitFor(() => expect(phase()).not.toBe("starting"));
    if (oversize) {
      act(() => MockMediaRecorder.instances[0]!.emit(new Blob([new Uint8Array(8 * 1024 * 1024 + 1)])));
    } else if (phase() === "recording") {
      fireEvent.click(button());
    }
    await waitFor(() => expect(button().textContent).toContain(label));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it("uploads when the recorder stops because its source ended", async () => {
    let finish!: (result: { kind: "ok" }) => void;
    uploadMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    render(view());
    await record();
    act(() => MockMediaRecorder.instances[0]!.finishFromSource());
    await waitFor(() => expect(phase()).toBe("uploading"));
    await waitFor(() => expect(uploadMock).toHaveBeenCalled());
    finish({ kind: "ok" });
    await waitFor(() => expect(phase()).toBe("idle"));
    removeBrowserVoiceAnchor(captureId());
  });

  it.each([
    { name: "the session changes", next: entry(VOICE, "s2"), sessionId: "s2", want: "idle" },
    { name: "the worker method changes", next: entry({ ...VOICE, method: "voice.v2" }), sessionId: "s1", want: "idle" },
    {
      name: "the browser action goes away",
      next: entry({ label: "Voice", method: "voice.transcribe" }),
      sessionId: "s1",
      want: null,
    },
  ])("releases the microphone when $name", async ({ next, sessionId, want }) => {
    const { stop, media } = stream();
    microphone(async () => media);
    const { rerender } = render(view());
    await record();
    entriesRef.current = [next];
    rerender(view(sessionId));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(phase()).toBe(want);
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it("releases the microphone on unmount", async () => {
    const { stop, media } = stream();
    microphone(async () => media);
    const { unmount } = render(view());
    await record();
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("aborts an upload in flight and drops its anchor on unmount", async () => {
    uploadMock.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = render(view());
    await record();
    fireEvent.click(button());
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));
    const id = captureId();
    unmount();
    expect((uploadMock.mock.calls[0]![6] as AbortSignal).aborted).toBe(true);
    expect(consumeBrowserVoiceAnchor(id, scope)).toBeNull();
  });

  it("stops and uploads at the two-minute limit", async () => {
    vi.useFakeTimers({ now: 10_000 });
    render(view());
    await act(async () => {
      fireEvent.click(button());
    });
    expect(phase()).toBe("recording");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(uploadMock.mock.calls[0]![5]).toBe(120_000);
    removeBrowserVoiceAnchor(captureId());
  });
});

describe("browser-local voice anchors", () => {
  it("are scope-bound and single-use", () => {
    registerBrowserVoiceAnchor("once", scope, draft);
    expect(consumeBrowserVoiceAnchor("once", { ...scope, pluginId: "other.plugin" })).toBeNull();
    expect(consumeBrowserVoiceAnchor("once", scope)).toEqual(draft);
    expect(consumeBrowserVoiceAnchor("once", scope)).toBeNull();
  });

  it("expire after ten minutes and keep only the newest 128", () => {
    vi.useFakeTimers();
    for (let i = 0; i < 129; i += 1) registerBrowserVoiceAnchor(`bounded-${i}`, scope, draft);
    expect(consumeBrowserVoiceAnchor("bounded-0", scope)).toBeNull();
    expect(consumeBrowserVoiceAnchor("bounded-128", scope)).toEqual(draft);
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(consumeBrowserVoiceAnchor("bounded-127", scope)).toBeNull();
  });
});
