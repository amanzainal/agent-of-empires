#!/usr/bin/env node

import { createInterface } from "node:readline";

const LIST_ID = 1;
let nextId = LIST_ID;

function request(method, params) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params })}\n`);
}

function publish(session_id, draft_operation) {
  request("ui.state.set", {
    slot: "composer-action",
    id: "dictate",
    session_id,
    payload: {
      label: "Dictate",
      method: "voice.transcribe",
      icon: "mic",
      browser_action: { kind: "voice-input" },
      draft_operation,
    },
  });
}

function transcribe(params) {
  const { capture_id, audio } = params.browser;
  const received = Buffer.from(audio.data_base64, "base64").length;
  const intact = received > 0 && received === audio.bytes && audio.duration_ms > 0 && !("composer" in params);
  publish(params.session_id, {
    kind: "replace-selection",
    id: `transcript-${capture_id}`,
    text: intact ? "dictated by the live worker" : `bad envelope: ${Object.keys(params)}`,
    capture_id,
  });
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line);
  if (message.id === LIST_ID) for (const session of message.result.sessions) publish(session.id);
  if (message.method === "voice.transcribe") transcribe(message.params);
});

request("sessions.list", {});
