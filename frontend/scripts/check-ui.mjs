// Dependency-free Chrome DevTools smoke check. Speech/network fixtures make
// regressions reproducible without API charges or a physical microphone.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "test-results");
mkdirSync(output, { recursive: true });
const binary = process.env.AVNI_BROWSER || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].find(existsSync);
assert.ok(binary, "Set AVNI_BROWSER to an installed Chrome or Edge executable.");
const target = process.env.AVNI_TEST_URL || "http://127.0.0.1:5174";
assert.equal((await fetch(target)).status, 200, "Start the frontend preview before running this check.");
const profile = mkdtempSync(path.join(tmpdir(), "avni-ui-check-"));
const browser = spawn(binary, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
let devtools;
browser.stderr.on("data", (chunk) => {
  const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
  if (match) devtools = match[1];
});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check, label, timeout = 10000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) { if (await check()) return; await pause(60); }
  throw Error(`Timed out: ${label}`);
}
let ws;
try {
  await waitFor(() => devtools, "browser startup");
  const endpoint = new URL(devtools);
  const tabs = await (await fetch(`http://${endpoint.host}/json/list`)).json();
  ws = new WebSocket(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  ws.onmessage = ({ data }) => {
    const packet = JSON.parse(data);
    if (packet.id) {
      const promise = pending.get(packet.id);
      pending.delete(packet.id);
      if (packet.error) promise?.reject(Error(packet.error.message));
      else promise?.resolve(packet.result);
    } else if (packet.method === "Runtime.exceptionThrown") exceptions.push(packet.params.exceptionDetails.exception?.description || packet.params.exceptionDetails.text);
  };
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); reject(Error(`DevTools timed out: ${method}`)); }, 10000);
      pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const response = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  }
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__sent = [];
    window.__audioStarts = 0;
    const nativeStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) { window.__audioStarts++; return nativeStart.apply(this, args); };
    const nativeResume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function() { return window.__blockAudio ? Promise.reject(Error('autoplay')) : nativeResume.call(this); };
    class MockSpeech {
      constructor() { window.__recognition = this; }
      start() { queueMicrotask(() => this.onstart?.()); }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    }
    window.SpeechRecognition = location.search.includes('unsupported') ? undefined : MockSpeech;
    window.webkitSpeechRecognition = undefined;
    window.__uploads = 0;
    window.__releasedTracks = 0;
    if (location.search.includes('recording') || location.search.includes('device-test')) {
      if (location.search.includes('device-test')) {
        const nativeCapture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value:async (options) => { window.__capturedStream = await nativeCapture(options); return window.__capturedStream; }});
      } else {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
        if (window.__denyRecording) throw Object.assign(Error('denied'), {name:'NotAllowedError'});
        return { getTracks: () => [{stop: () => window.__releasedTracks++}] };
      }});
      window.MediaRecorder = class {
        static isTypeSupported() { return true; }
        constructor() { this.mimeType = 'audio/webm;codecs=opus'; }
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; this.ondataavailable?.({data:new Blob([new Uint8Array(400)])}); this.onstop?.(); }
      };
      }
      const nativeFetch = window.fetch.bind(window);
      window.fetch = async (url, options) => {
        if (!String(url).includes('/transcribe')) return nativeFetch(url, options);
        window.__uploads++;
        window.__recordedBytes = options.body.size;
        window.__recordedType = options.body.type;
        window.__transcriptionUrl = String(url);
        return new Response(JSON.stringify(window.__transcriptionError ? {detail:'Transcription is temporarily unavailable.'} : {text:'A recorded voice question'}), {status:window.__transcriptionError ? 502 : 200, headers:{'Content-Type':'application/json'}});
      };
    } else window.MediaRecorder = undefined;
    const samples = new Float32Array(17640);
    for (let i=0; i<samples.length; i++) samples[i] = Math.sin(i * .03) * .01;
    const encoded = btoa(Array.from(new Uint8Array(samples.buffer), x => String.fromCharCode(x)).join(''));
    const NativeSocket = window.WebSocket;
    class MockSocket {
      static OPEN = 1;
      static CLOSED = 3;
      constructor(url, protocols) {
        if (!String(url).endsWith('/ws')) return new NativeSocket(url, protocols);
        this.readyState = 1; window.__socket = this; setTimeout(() => this.onopen?.(), 15);
      }
      send(raw) {
        const data = JSON.parse(raw);
        window.__sent.push(data);
        const packet = (body) => this.onmessage?.({ data: JSON.stringify(body) });
        if (data.text === 'stall forever') return;
        if (data.text === 'pipeline error') { setTimeout(() => packet({ type: 'error', message: 'Speech provider temporarily unavailable.' }), 30); return; }
        setTimeout(() => {
          packet({ type: 'sentence', text: 'That sounds lovely.', emotion: 'happy', pose: 'wave', audio_base64: encoded, sample_rate: 44100, phonemes: [{ phoneme: 'm', start: 0, end: .2 }, { phoneme: 'aɪ', start: .2, end: .4 }] });
          packet({ type: 'sentence', text: 'Tell me more.', emotion: 'neutral', pose: 'idle', audio_base64: encoded, sample_rate: 44100, phonemes: [] });
          packet({ type: 'done' });
        }, 40);
      }
      close() { this.readyState = 3; this.onclose?.(); }
    }
    window.WebSocket = MockSocket;
  ` });
  async function navigate(suffix = "") {
    await cdp("Page.navigate", { url: target + "/" + suffix });
    try {
      await waitFor(() => evaluate("document.querySelector('.connection-badge')?.textContent === 'Connected'"), "connected UI");
    } catch (error) {
      console.error("Browser diagnostics:", await evaluate("document.body.innerText"), exceptions);
      await screenshot("failure.png");
      throw error;
    }
  }
  async function screenshot(name) {
    const capture = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(path.join(output, name), Buffer.from(capture.data, "base64"));
  }
  async function typeAndSend(text) {
    await evaluate(`(() => { const input = document.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(text)}); input.dispatchEvent(new Event('input', {bubbles:true})); })()`);
    await pause(30);
    await evaluate("document.querySelector('.message-composer').requestSubmit()");
    await waitFor(() => evaluate("document.querySelector('.thinking-message') === null"), "reply completion");
  }
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await navigate();
  await pause(500);
  await screenshot("desktop.png");
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
  await typeAndSend("Hello Avni");
  await waitFor(() => evaluate("document.querySelector('.message-assistant')?.textContent.includes('Tell me more.')"), "streamed response");
  assert.equal(await evaluate("window.__sent[0].text"), "Hello Avni");
  await waitFor(() => evaluate("window.__audioStarts === 2"), "sequential audio playback");
  await typeAndSend("Do you remember my greeting?");
  assert.equal(await evaluate("window.__sent[1].history[0].content"), "Hello Avni");
  assert.equal(await evaluate("window.__sent[1].history[1].content"), "That sounds lovely. Tell me more.");

  await evaluate("document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("document.querySelector('.voice-button').textContent.includes('Stop & send')"), "microphone start");
  await evaluate("window.__recognition.onresult({results:[[{transcript:'A story about stars'}]]})");
  assert.equal(await evaluate("document.querySelector('textarea').value"), "A story about stars");
  assert.equal(await evaluate("document.querySelector('.send-button').disabled"), true);
  await evaluate("window.__recognition.onend()");
  await waitFor(() => evaluate("window.__sent.length === 3"), "voice submission");
  assert.equal(await evaluate("window.__sent[2].text"), "A story about stars");
  await waitFor(() => evaluate("document.querySelector('.thinking-message') === null"), "voice reply");
  await screenshot("conversation.png");

  await evaluate("document.querySelector('.voice-button').click()");
  await pause(30);
  await evaluate("window.__recognition.onerror({error:'not-allowed'}); window.__recognition.onend()");
  assert.equal(await evaluate("document.querySelector('[role=alert]').textContent.includes('denied')"), true);
  assert.equal(await evaluate("window.__sent.length"), 3);
  assert.equal(await evaluate("document.querySelector('.voice-button').getAttribute('aria-pressed')"), "false");
  await evaluate("document.querySelector('.voice-button').click()");
  await pause(30);
  await evaluate("window.__recognition.onerror({error:'network'}); window.__recognition.onend()");
  assert.equal(await evaluate("document.querySelector('[role=alert]').textContent.includes('could not connect')"), true);
  await typeAndSend("pipeline error");
  await waitFor(() => evaluate("document.querySelector('[role=alert]')?.textContent.includes('temporarily unavailable')"), "backend error visibility");
  assert.equal(await evaluate("document.querySelector('textarea').disabled"), false);
  await evaluate("document.querySelector('.sound-button').click()");
  assert.equal(await evaluate("document.querySelector('.sound-button').getAttribute('aria-pressed')"), "true");

  await evaluate("window.__socket.close()");
  await waitFor(() => evaluate("document.querySelector('.connection-badge')?.textContent === 'Reconnecting'"), "disconnect state");
  await waitFor(() => evaluate("document.querySelector('.connection-badge')?.textContent === 'Connected'"), "automatic reconnect");
  assert.equal(await evaluate("window.__sent.length"), 4);

  await navigate();
  await evaluate("window.__blockAudio = true");
  await typeAndSend("test blocked playback");
  await waitFor(() => evaluate("!!document.querySelector('.audio-notice')"), "audio recovery message");
  await evaluate("window.__blockAudio = false; document.querySelector('.audio-notice button').click()");
  await waitFor(() => evaluate("window.__audioStarts > 0 && !document.querySelector('.audio-notice')"), "audio recovery");
  await navigate("?unsupported");
  assert.equal(await evaluate("document.querySelector('.voice-button').disabled"), true);
  assert.equal(await evaluate("document.querySelector('.voice-hint').textContent.includes('unavailable')"), true);
  await typeAndSend("typed fallback");
  await waitFor(() => evaluate("document.querySelector('.message-assistant')?.textContent.includes('Tell me more.')"), "unsupported browser typed fallback");
  await evaluate("document.querySelector('.intro-button').click()");
  await waitFor(() => evaluate("window.__sent.length === 2 && !document.querySelector('.thinking-message')"), "introduction request");
  assert.equal(await evaluate("window.__sent[1].text.includes('Introduce yourself as Avni')"), true);
  await evaluate("document.querySelector('.new-chat').click()");
  assert.equal(await evaluate("document.querySelectorAll('.message').length"), 0);
  await typeAndSend("A fresh conversation");
  assert.deepEqual(await evaluate("window.__sent[2].history"), []);
  await evaluate("document.querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true}))");
  assert.equal(await evaluate("window.__sent.length"), 3);

  async function startStalledRequest() {
    await evaluate("(() => {const input=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'stall forever');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await pause(30);
    await evaluate("document.querySelector('.message-composer').requestSubmit()");
    await waitFor(()=>evaluate("!!document.querySelector('.cancel-reply')"),"stalled request cancel control");
  }
  await navigate();
  await startStalledRequest();
  await evaluate("document.querySelector('.cancel-reply').click()");
  await waitFor(()=>evaluate("!document.querySelector('.thinking-message') && document.querySelector('.connection-badge').textContent==='Connected'"),"cancelled request unlock");
  assert.equal(await evaluate("document.querySelector('textarea').disabled"),false);
  await typeAndSend("Recovered after cancellation");
  assert.equal(await evaluate("window.__sent.length"),2);
  await startStalledRequest();
  assert.equal(await evaluate("document.querySelector('.new-chat').disabled"),false);
  await evaluate("document.querySelector('.new-chat').click()");
  await waitFor(()=>evaluate("document.querySelectorAll('.message').length===0 && document.querySelector('.connection-badge').textContent==='Connected'"),"new conversation during stall");
  await startStalledRequest();
  await waitFor(()=>evaluate("!document.querySelector('.thinking-message') && document.querySelector('[role=alert]')?.textContent.includes('stalled')"),"automatic stalled-request recovery",30000);
  assert.equal(await evaluate("document.querySelector('textarea').disabled"),false);
  await waitFor(()=>evaluate("document.querySelector('.connection-badge').textContent==='Connected'"),"post-timeout reconnection");
  await typeAndSend("Recovered after timeout");

  await navigate("?recording");
  await evaluate("const language = document.querySelector('select'); language.value='hi-IN'; language.dispatchEvent(new Event('change',{bubbles:true}))");
  await evaluate("document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("document.querySelector('.voice-button').textContent.includes('Stop & send')"), "recording start");
  await evaluate("document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("window.__sent.length === 1"), "recording transcription to chat");
  assert.equal(await evaluate("window.__sent[0].text"), "A recorded voice question");
  assert.equal(await evaluate("window.__releasedTracks"), 1);
  assert.equal(await evaluate("window.__transcriptionUrl.includes('language=hi')"), true);
  await waitFor(() => evaluate("!document.querySelector('.thinking-message')"), "recorded voice response");
  await evaluate("document.querySelector('.voice-button').click()");
  await pause(30);
  await evaluate("document.querySelector('[aria-label=\"Cancel voice input\"]').click()");
  assert.equal(await evaluate("window.__uploads"), 1);
  assert.equal(await evaluate("window.__releasedTracks"), 2);
  await evaluate("window.__denyRecording = true; document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("document.querySelector('[role=alert]')?.textContent.includes('denied')"), "recording permission feedback");
  await evaluate("window.__denyRecording = false; window.__transcriptionError = true; document.querySelector('.voice-button').click()");
  await pause(30);
  await evaluate("document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("document.querySelector('[role=alert]')?.textContent.includes('Transcription is temporarily unavailable')"), "recording provider error");
  assert.equal(await evaluate("window.__sent.length"), 1);

  // Exercise the browser's real MediaRecorder using Chrome's synthetic device.
  // This never accesses the user's physical microphone.
  await navigate("?device-test");
  await evaluate("document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("document.querySelector('.voice-button').textContent.includes('Stop & send')"), "native recorder start");
  await pause(600);
  await evaluate("document.querySelector('.voice-button').click()");
  await waitFor(() => evaluate("window.__sent.length === 1"), "native recorder transcription");
  assert.equal(await evaluate("window.__recordedBytes > 100"), true);
  assert.equal(await evaluate("window.__recordedType.includes('audio/')"), true);
  assert.equal(await evaluate("window.__capturedStream.getTracks().every(track => track.readyState === 'ended')"), true);

  await navigate("?recording");
  await screenshot("desktop.png");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await navigate("?recording");
  await pause(200);
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, "mobile must not scroll horizontally");
  assert.equal(await evaluate("document.querySelector('.send-button').getBoundingClientRect().right <= innerWidth"), true);
  await screenshot("mobile.png");
  assert.deepEqual(exceptions, [], "browser runtime exceptions");
  console.log("PASS: desktop/mobile layout, typed chat, introduction, new conversation, history reset, streaming, native MediaRecorder with a synthetic device, language selection, recorded voice transcription, speech fallback, permission/network errors, audio, mute, reconnect, and typed fallback.");
  console.log("Screenshots:", output);
  await cdp("Browser.close");
} finally {
  ws?.close();
  browser.kill();
}
