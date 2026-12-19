// Minimal DevTools-protocol driver for headless Chrome (kept outside the repo). Node's built-in
// WebSocket is the transport, so there is nothing to install.
// usage: import { launch } from "./cdp-lib.mjs"; const b = await launch({ width, height }); … await b.close();
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VK = { Escape: 27, Slash: 191, "/": 191, Enter: 13, ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35 };

export async function launch({ width = 1280, height = 1500 } = {}) {
  // Port 0 makes Chrome pick a free debug port itself and report it in <user-data-dir>/DevToolsActivePort.
  // Picking a random port is not safe on this machine: when the port is already taken by another debug
  // Chrome, our Chrome listens elsewhere while /json/list on "our" port keeps answering with SOMEBODY
  // ELSE's tabs, and this driver would then click around in that other browser. Reading the port back
  // from our own profile makes the connection ours by construction.
  const profile = mkdtempSync(join(tmpdir(), "ps-cdp-"));
  const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, "--enable-logging=stderr", "--allow-file-access-from-files", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const consoleLines = [];
  chrome.stderr.on("data", (d) => consoleLines.push(String(d)));
  let ws, seq = 0;
  const pending = new Map();
  let target = null;
  let PORT = 0;
  for (let i = 0; i < 80 && !PORT; i++) {
    await sleep(250);
    try { PORT = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0].trim()) || 0; } catch {}
  }
  if (!PORT) { chrome.kill(); throw new Error("Chrome did not report its debug port"); }
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250);
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch {}
  }
  if (!target) { chrome.kill(); throw new Error("Chrome did not expose a debugging target"); }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error("eval: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + " in " + expression.slice(0, 100));
    return r.result.value;
  };
  const open = async (file, hash = "") => {
    await send("Page.navigate", { url: pathToFileURL(file).href + hash });
    for (let i = 0; i < 60; i++) { await sleep(150); if (await ev("document.readyState === 'complete'")) break; }
    await sleep(400);
  };
  // Text goes in as typed characters, so inputs and their handlers see the real thing.
  const type = async (text) => { await send("Input.insertText", { text }); await sleep(250); };
  // An element with no box (it sits in a hidden panel) would turn the click into one at 0,0 on
  // whatever happens to be there, so that is an error rather than a silent miss.
  const box = (selector, index = 0) => ev(`(function(){var e=document.querySelectorAll(${JSON.stringify(selector)})[${index}];if(!e)return null;e.scrollIntoView({block:"center"});var r=e.getBoundingClientRect();if(!r.width||!r.height)throw new Error("no layout box for "+${JSON.stringify(selector)}+"[${index}]");return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()`);
  const mouse = (x, y, type, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...extra });
  const move = async (selector, index = 0) => { const b = await box(selector, index); await sleep(80); await mouse(b.x, b.y, "mouseMoved"); await sleep(220); return b; };
  const click = async (selector, index = 0) => {
    const b = await box(selector, index);
    if (!b) throw new Error("no element for " + selector);
    await sleep(80);
    await mouse(b.x, b.y, "mouseMoved"); await mouse(b.x, b.y, "mousePressed", { button: "left", clickCount: 1 }); await mouse(b.x, b.y, "mouseReleased", { button: "left", clickCount: 1 });
    await sleep(180);
    return b;
  };
  // Escape closing a dialog is the browser's own default action: it needs the virtual key code too.
  const key = async (k, code = k, text) => {
    const codes = { key: k, code, windowsVirtualKeyCode: VK[k], nativeVirtualKeyCode: VK[k] };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...codes, ...(text ? { text } : {}) });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...codes });
    await sleep(250);
  };
  const shot = async (file) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(file, Buffer.from(r.data, "base64")); };
  const issues = () => consoleLines.filter((l) => /Uncaught|TypeError|ReferenceError|SyntaxError|\[templates\]|CONSOLE.*error/i.test(l));
  const close = async () => {
    try { ws && ws.close(); } catch {}
    chrome.kill();
    await sleep(400);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  };
  return { send, ev, open, box, move, click, key, type, shot, issues, close, sleep };
}
