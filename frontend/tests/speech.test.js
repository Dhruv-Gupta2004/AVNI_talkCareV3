import test from "node:test";
import assert from "node:assert/strict";
import { createSpeechController } from "../src/VoiceInput/speechController.js";

function setup() {
  const events = { states: [], drafts: [], sent: [], errors: [] };
  let recognition;
  class Recognition {
    constructor() { recognition = this; }
    start() { this.started = true; }
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
    result(text) { this.onresult({ results: [[{ transcript: text }]] }); }
  }
  const controller = createSpeechController({ Recognition,
    onState: (state) => events.states.push(state), onTranscript: (text) => events.drafts.push(text),
    onSubmit: (text) => events.sent.push(text), onError: (error) => events.errors.push(error),
  });
  return { controller, events, recognition: () => recognition };
}

test("a natural speech end submits the final transcript once without restarting", () => {
  const { controller, events, recognition } = setup();
  controller.start("hi-IN");
  const session = recognition();
  assert.equal(session.lang, "hi-IN");
  assert.equal(events.states.at(-1), "starting");
  session.onstart();
  session.result("hello");
  session.result("hello Avni");
  session.onend();
  session.onend();
  assert.deepEqual(events.sent, ["hello Avni"]);
  assert.deepEqual(events.drafts, ["hello", "hello Avni"]);
  assert.equal(events.states.at(-1), "idle");
  controller.dispose();
});

test("Stop waits for final recognition; it does not send the interim draft", () => {
  const { controller, events, recognition } = setup();
  controller.start();
  recognition().onstart();
  recognition().result("tell me");
  controller.stop();
  assert.equal(recognition().stopped, true);
  assert.deepEqual(events.sent, []);
  recognition().result("tell me a story");
  recognition().onend();
  assert.deepEqual(events.sent, ["tell me a story"]);
  controller.dispose();
});

for (const error of ["not-allowed", "network", "audio-capture", "no-speech"]) {
  test(`${error} displays a useful error, retains the draft, and never auto-sends`, () => {
    const { controller, events, recognition } = setup();
    controller.start();
    recognition().result("unfinished draft");
    recognition().onerror({ error });
    recognition().onend();
    assert.equal(events.states.at(-1), "idle");
    assert.ok(events.errors.at(-1).length > 30);
    assert.equal(events.drafts.at(-1), "unfinished draft");
    assert.deepEqual(events.sent, []);
    controller.dispose();
  });
}

test("Cancel aborts recognition without sending or restarting", () => {
  const { controller, events, recognition } = setup();
  controller.start();
  recognition().result("cancel this");
  controller.cancel();
  recognition().onend();
  assert.equal(recognition().aborted, true);
  assert.deepEqual(events.sent, []);
  assert.equal(events.states.at(-1), "idle");
  controller.dispose();
});

test("late events from a failed session cannot submit a subsequent session", () => {
  const { controller, events, recognition } = setup();
  controller.start();
  const old = recognition();
  old.onerror({ error: "network" });
  controller.start();
  assert.equal(old.onend, null);
  recognition().result("new session");
  recognition().onend();
  assert.deepEqual(events.sent, ["new session"]);
  controller.dispose();
});
