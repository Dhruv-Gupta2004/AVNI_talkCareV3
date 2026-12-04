import test from "node:test";
import assert from "node:assert/strict";
import { AudioPlayer, decodePCM } from "../src/renderer/audioPlayer.js";

const audio = btoa(String.fromCharCode(...new Uint8Array(new Float32Array([0, .25, -.25]).buffer)));
const item = (text) => ({ type: "sentence", text, audio_base64: audio, sample_rate: 44100, phonemes: [{ phoneme: "m", start: 0, end: 1 }] });
const tick = () => new Promise((resolve) => setImmediate(resolve));
function setup(resume = async () => {}, startError = false) {
  const sources = [], frames = [], errors = [], speaking = [];
  const context = {
    state: "running", currentTime: 0, resume, destination: {}, close() {},
    createGain: () => ({ gain: { value: 1 }, connect() {} }),
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource() {
      const source = { connect() {}, disconnect() {}, start() { if (startError) throw Error("could not start"); this.started = true; }, stop() { if (!this.started) throw Error("source never started"); this.stopped = true; } };
      sources.push(source);
      return source;
    },
  };
  const player = new AudioPlayer({ createContext: () => context,
    onFrame: (frame) => frames.push(frame), onSpeaking: (value) => speaking.push(value), onError: (value) => errors.push(value),
    requestFrame: () => 1, cancelFrame() {},
  });
  return { player, sources, frames, errors, speaking };
}

test("streamed sentences play sequentially even while audio resume is pending", async () => {
  const { player, sources, speaking } = setup();
  player.enqueue([item("first")]);
  player.enqueue([item("second")]);
  await tick();
  assert.equal(sources.length, 1);
  sources[0].onended();
  await tick();
  assert.equal(sources.length, 2);
  sources[1].onended();
  assert.equal(speaking.at(-1), false);
  player.dispose();
});

test("new request stops active audio and drops its remaining queue", async () => {
  const { player, sources, frames } = setup();
  player.enqueue([item("old"), item("also old")]);
  await tick();
  player.stop();
  assert.equal(sources[0].stopped, true);
  assert.equal(sources[0].onended, null);
  assert.equal(player.queue.length, 0);
  assert.equal(frames.at(-1).viseme, "sil");
  player.enqueue([item("new")]);
  await tick();
  assert.equal(sources.length, 2);
  player.dispose();
});

test("stop during resume prevents stale audio from starting", async () => {
  let resume;
  const { player, sources } = setup(() => new Promise((resolve) => { resume = resolve; }));
  player.enqueue([item("stale")]);
  player.stop();
  resume();
  await tick();
  assert.equal(sources.length, 0);
  player.dispose();
});

test("blocked playback retains the sentence and retries on an explicit unlock", async () => {
  let blocked = true;
  const { player, sources, errors } = setup(async () => { if (blocked) throw Error("autoplay"); });
  player.enqueue([item("retry me")]);
  await tick();
  assert.equal(player.queue.length, 1);
  assert.match(errors.at(-1), /Enable audio/);
  blocked = false;
  await player.unlock();
  await tick();
  assert.equal(sources.length, 1);
  player.setMuted(true);
  assert.equal(player.gain.gain.value, 0);
  player.setMuted(false);
  assert.equal(player.gain.gain.value, 1);
  player.dispose();
});

test("PCM preserves signed float samples and rejects an incomplete frame", () => {
  assert.deepEqual([...decodePCM(audio)], [0, .25, -.25]);
  assert.throws(() => decodePCM(btoa("bad")));
  const invalid = btoa(String.fromCharCode(...new Uint8Array(new Float32Array([NaN]).buffer)));
  assert.throws(() => decodePCM(invalid));
});

test("a failed audio start is cleaned up before the next stop or request", async () => {
  const { player, errors } = setup(undefined, true);
  player.enqueue([item("cannot start")]);
  await tick();
  assert.match(errors.at(-1), /could not be played/);
  assert.equal(player.source, null);
  assert.doesNotThrow(() => player.stop());
  player.dispose();
});
