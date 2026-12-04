import { PHONEME_TO_VISEME } from "./viseme_map.js";

export function decodePCM(encoded) {
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  if (!bytes.length || bytes.length % 4) throw new Error("Invalid float32 audio data.");
  const samples = new Float32Array(bytes.buffer);
  if (!samples.every(Number.isFinite)) throw new Error("Audio contains invalid samples.");
  return samples;
}

export class AudioPlayer {
  constructor({ createContext, onFrame, onSpeaking, onError,
    requestFrame = (callback) => globalThis.requestAnimationFrame(callback),
    cancelFrame = (id) => globalThis.cancelAnimationFrame(id) }) {
    Object.assign(this, { createContext, onFrame, onSpeaking, onError, requestFrame, cancelFrame });
    this.queue = [];
    this.epoch = 0;
    this.busy = false;
    this.muted = false;
  }

  ensureContext() {
    if (!this.context || this.context.state === "closed") {
      this.context = this.createContext();
      this.gain = this.context.createGain();
      this.gain.connect(this.context.destination);
      this.gain.gain.value = this.muted ? 0 : 1;
    }
    return this.context;
  }

  async unlock() {
    try {
      const context = this.ensureContext();
      await context.resume();
      this.onError("");
      this.playNext();
    } catch {
      this.onError("Audio is paused by your browser. Click Enable audio to hear Avni.");
    }
  }

  setMuted(value) {
    this.muted = value;
    if (this.gain) this.gain.gain.value = value ? 0 : 1;
  }

  enqueue(items) {
    this.queue.push(...items.filter((item) => item.type === "sentence"));
    this.playNext();
  }

  async playNext() {
    if (this.busy || !this.queue.length) return;
    this.busy = true; // Lock before resume(), which may be asynchronous.
    const epoch = this.epoch;
    const item = this.queue.shift();
    let context;
    try {
      context = this.ensureContext();
      await context.resume();
    } catch {
      if (epoch !== this.epoch) return;
      this.queue.unshift(item);
      this.busy = false;
      this.onError("Audio is paused by your browser. Click Enable audio to hear Avni.");
      return;
    }
    if (epoch !== this.epoch) return;

    try {
      const samples = decodePCM(item.audio_base64);
      const buffer = context.createBuffer(1, samples.length, item.sample_rate || 44100);
      buffer.copyToChannel(samples, 0);
      const source = context.createBufferSource();
      this.source = source;
      source.buffer = buffer;
      source.connect(this.gain);
      const startAt = context.currentTime + 0.04;
      const phonemes = Array.isArray(item.phonemes) ? item.phonemes : [];
      let lastViseme;
      this.onSpeaking(true);
      const animate = () => {
        if (epoch !== this.epoch) return;
        const elapsed = context.currentTime - startAt;
        const phoneme = phonemes.find((entry) => elapsed >= entry.start && elapsed < entry.end);
        const viseme = PHONEME_TO_VISEME[phoneme?.phoneme] || "sil";
        if (viseme !== lastViseme) {
          lastViseme = viseme;
          this.onFrame({ text: item.text || "", emotion: item.emotion || "neutral", pose: item.pose || "idle", viseme });
        }
        this.frame = this.requestFrame(animate);
      };
      source.onended = () => {
        if (epoch !== this.epoch) return;
        this.cancelFrame(this.frame);
        source.disconnect();
        this.source = null;
        this.busy = false;
        if (this.queue.length) this.playNext();
        else {
          this.onSpeaking(false);
          this.onFrame({ text: item.text || "", emotion: "neutral", pose: "default", viseme: "sil" });
        }
      };
      source.start(startAt);
      animate();
    } catch {
      this.cancelFrame(this.frame);
      if (this.source) {
        this.source.onended = null;
        this.source.disconnect();
        this.source = null;
      }
      this.busy = false;
      this.onSpeaking(false);
      this.onError("This reply’s audio could not be played. You can read the reply in the conversation.");
      this.playNext();
    }
  }

  stop() {
    this.epoch++;
    this.cancelFrame(this.frame);
    if (this.source) {
      this.source.onended = null;
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    }
    this.queue = [];
    this.busy = false;
    this.onSpeaking(false);
    this.onFrame({ text: "", emotion: "neutral", pose: "default", viseme: "sil" });
  }

  dispose() {
    this.stop();
    if (this.context && this.context.state !== "closed") this.context.close();
  }
}
