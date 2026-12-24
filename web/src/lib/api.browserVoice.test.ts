import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BROWSER_VOICE_MAX_AUDIO_BYTES, invokePluginBrowserVoiceInput } from "./api";

const fetchSpy = vi.fn<typeof fetch>();
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const upload = (audio: Blob, signal?: AbortSignal) =>
  invokePluginBrowserVoiceInput(
    "dev.example/voice",
    "voice.transcribe",
    "session-1",
    "capture-1",
    audio,
    1_234.2,
    signal,
  );

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("invokePluginBrowserVoiceInput", () => {
  it("sends only the opaque capture id, scoped metadata, and encoded audio", async () => {
    fetchSpy.mockResolvedValueOnce(reply(202, { ok: true }));
    const signal = new AbortController().signal;
    const audio = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm;codecs=opus" });

    await expect(upload(audio, signal)).resolves.toEqual({ kind: "ok" });
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("/api/plugins/dev.example%2Fvoice/browser-voice-input");
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBe(signal);
    expect(JSON.parse(init!.body as string)).toEqual({
      method: "voice.transcribe",
      session_id: "session-1",
      capture_id: "capture-1",
      audio: { mime_type: "audio/webm;codecs=opus", duration_ms: 1_235, data_base64: "AQID" },
    });
  });

  it("surfaces a server rejection message", async () => {
    fetchSpy.mockResolvedValueOnce(reply(415, { message: "Unsupported browser voice input audio type" }));
    await expect(upload(new Blob(["abc"], { type: "audio/aac" }))).resolves.toEqual({
      kind: "error",
      message: "Unsupported browser voice input audio type",
    });
  });

  it("rejects oversized audio before sending it", async () => {
    const audio = new Blob([new Uint8Array(BROWSER_VOICE_MAX_AUDIO_BYTES + 1)], { type: "audio/webm" });
    expect((await upload(audio)).kind).toBe("error");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
