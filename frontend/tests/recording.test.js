import test from "node:test";
import assert from "node:assert/strict";
import { createRecordingController } from "../src/VoiceInput/recordingController.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function setup({ getUserMedia, request } = {}) {
  const events = { sent: [], drafts: [], errors: [], states: [], uploads: [], released: 0 };
  let recorder;
  const stream = { getTracks: () => [{ stop: () => events.released++ }] };
  class Recorder {
    static isTypeSupported(type) { return type === "audio/webm;codecs=opus"; }
    constructor() { recorder = this; this.mimeType = "audio/webm;codecs=opus"; }
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob([new Uint8Array(200)]) });
      this.onstop?.();
    }
  }
  const controller = createRecordingController({ Recorder,
    mediaDevices: { getUserMedia: getUserMedia || (async () => stream) },
    urlForLanguage: (language) => `http://backend/transcribe?language=${language}`,
    request: request || (async (url, options) => { events.uploads.push({ url, options }); return { ok: true, json: async () => ({ text: "A voice question" }) }; }),
    onState: (value) => events.states.push(value), onTranscript: (value) => events.drafts.push(value),
    onSubmit: (value) => events.sent.push(value), onError: (value) => events.errors.push(value),
  });
  return { controller, events, stream, recorder: () => recorder };
}

test("recording uploads actual audio, releases microphone, and submits the transcript once", async () => {
  const { controller, events } = setup();
  await controller.start("hi-IN");
  assert.equal(events.states.at(-1), "listening");
  controller.stop();
  await tick();
  assert.deepEqual(events.sent, ["A voice question"]);
  assert.equal(events.uploads.length, 1);
  assert.equal(events.uploads[0].options.body.size, 200);
  assert.match(events.uploads[0].options.headers["Content-Type"], /audio\/webm/);
  assert.equal(events.released, 1);
  assert.equal(events.states.at(-1), "idle");
  controller.dispose();
});

test("cancel discards the clip and releases the microphone without uploading", async () => {
  const { controller, events } = setup();
  await controller.start("en-IN");
  controller.cancel();
  await tick();
  assert.equal(events.released, 1);
  assert.deepEqual(events.uploads, []);
  assert.deepEqual(events.sent, []);
  controller.dispose();
});

test("permission denial is visible and does not leave the microphone button busy", async () => {
  const { controller, events } = setup({ getUserMedia: async () => { throw Object.assign(Error(), { name: "NotAllowedError" }); } });
  await controller.start("en-IN");
  assert.match(events.errors.at(-1), /denied/);
  assert.equal(events.states.at(-1), "idle");
  assert.deepEqual(events.sent, []);
  controller.dispose();
});

test("cancel during the permission prompt releases a late-granted stream", async () => {
  let grant;
  const { controller, events, stream } = setup({ getUserMedia: () => new Promise((resolve) => { grant = resolve; }) });
  const starting = controller.start("en-IN");
  controller.cancel();
  grant(stream);
  await starting;
  assert.equal(events.released, 1);
  assert.deepEqual(events.sent, []);
  assert.equal(events.states.at(-1), "idle");
  controller.dispose();
});

test("failed transcription unlocks controls and never submits an empty message", async () => {
  const { controller, events } = setup({ request: async () => ({ ok: false, status: 502, json: async () => ({ detail: "Transcription service unavailable" }) }) });
  await controller.start("en-IN");
  controller.stop();
  await tick();
  assert.match(events.errors.at(-1), /unavailable/);
  assert.equal(events.states.at(-1), "idle");
  assert.deepEqual(events.sent, []);
  controller.dispose();
});

test("cancel during transcription aborts upload and ignores any late result", async () => {
  let respond, signal;
  const { controller, events } = setup({ request: (_url, options) => { signal = options.signal; return new Promise((resolve) => { respond = resolve; }); } });
  await controller.start("en-IN");
  controller.stop();
  controller.cancel();
  assert.equal(signal.aborted, true);
  respond({ ok: true, json: async () => ({ text: "stale" }) });
  await tick();
  assert.deepEqual(events.sent, []);
  controller.dispose();
});

test("cancel while the transcription JSON is loading cannot send a stale message", async () => {
  let finishJson;
  const { controller, events } = setup({ request: async () => ({ ok: true, json: () => new Promise((resolve) => { finishJson = resolve; }) }) });
  await controller.start("en-IN");
  controller.stop();
  await tick();
  controller.cancel();
  finishJson({ text: "Do not send this cancelled message" });
  await tick();
  assert.deepEqual(events.sent, []);
  assert.deepEqual(events.drafts, []);
  controller.dispose();
});

test("an old recorder stop event cannot release a newer recording's microphone", async () => {
  const { controller, events, recorder } = setup();
  await controller.start("en-IN");
  const oldStop = recorder().onstop;
  controller.cancel();
  await controller.start("en-IN");
  await oldStop();
  assert.equal(events.released, 1, "only the cancelled recording should release its tracks");
  assert.equal(events.states.at(-1), "listening");
  assert.deepEqual(events.sent, []);
  controller.dispose();
});
