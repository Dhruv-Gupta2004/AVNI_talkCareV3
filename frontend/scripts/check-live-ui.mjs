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
const target = process.env.AVNI_TEST_URL || "http://127.0.0.1:5173";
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

  await cdp("Page.addScriptToEvaluateOnNewDocument", {source: `
    window.__packets=[]; window.__audioStarts=0;
    const NativeSocket=window.WebSocket;
    window.WebSocket=class extends NativeSocket {
      constructor(...args){ super(...args); if(String(args[0]).endsWith('/ws')) this.addEventListener('message',event=>{const data=JSON.parse(event.data);window.__packets.push({type:data.type,text:data.text,audio:!!data.audio_base64});}); }
    };
    const nativeStart=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){window.__audioStarts++;return nativeStart.apply(this,args);};
  `});
  await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await cdp("Page.navigate",{url:target});
  await waitFor(()=>evaluate("document.querySelector('.connection-badge')?.textContent==='Connected'"),'live backend connection');
  await evaluate("document.querySelectorAll('.prompt-list button')[1].click()");
  let failure;
  try {
    await waitFor(()=>evaluate("!!document.querySelector('.message-assistant') && !document.querySelector('.thinking-message')"),'live introduction completion',45000);
    await waitFor(()=>evaluate("window.__audioStarts===window.__packets.filter(packet=>packet.type==='sentence').length && !document.querySelector('.stage-speaking')"),'entire introduction audio queue',30000);
    await evaluate("(() => {const input=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Say hello again in exactly one short sentence.');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await pause(30);
    await evaluate("document.querySelector('.message-composer').requestSubmit()");
    await waitFor(()=>evaluate("document.querySelectorAll('.message-assistant').length===2 && !document.querySelector('.thinking-message')"),'second real request',25000);
    await waitFor(()=>evaluate("window.__audioStarts===window.__packets.filter(packet=>packet.type==='sentence').length && !document.querySelector('.stage-speaking')"),'second reply complete audio',15000);
    assert.equal(await evaluate("document.querySelector('.voice-button').disabled"),false);
    await evaluate("document.querySelector('.sound-button').click()");
    assert.equal(await evaluate("document.querySelector('.sound-button').getAttribute('aria-pressed')"),'true');
    await evaluate("document.querySelector('.sound-button').click()");
    assert.equal(await evaluate("document.querySelector('.sound-button').getAttribute('aria-pressed')"),'false');
  } catch(error){failure=error.message;}
  const result=await evaluate("({body:document.body.innerText,packets:window.__packets,audioStarts:window.__audioStarts})");
  result.exceptions=exceptions; result.failure=failure || null;
  writeFileSync(path.join(output,'live-browser.json'),JSON.stringify(result,null,2));
  const shot=await cdp('Page.captureScreenshot',{format:'png'});
  writeFileSync(path.join(output,'live-browser.png'),Buffer.from(shot.data,'base64'));
  console.log(JSON.stringify(result,null,2));
  assert.equal(failure,undefined);
  assert.deepEqual(exceptions,[]);
  console.log('PASS: actual browser -> real backend -> actual AI/TTS -> rendered reply and audio.');
  await cdp('Browser.close');
} finally {ws?.close();browser.kill();}
