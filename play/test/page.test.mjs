// The playground's page in a real browser, against a site started on this machine whose runner
// is a stand-in this file starts: a run and a poll take as long as a test says, and no sandbox
// is needed.
//
//   PLAY_URL=http://127.0.0.1:4391 PLAY_SECRET=stand-in SITE_DB=/tmp/x/site.db quillo run main.qwe --port 4390
//   PLAY_SITE=http://localhost:4390 PLAY_STANDIN=4391 node --test play/test/page.test.mjs
//
// One headless Chrome, started and stopped here (CHROME names the program; else where it usually
// is on this system). Without PLAY_SITE the tests are skipped. PLAY_WAIT_MS is how long a step
// may take (30000): more on a machine that is busy with something else.
//
// What it holds the page to: a run and its loop of polls are calls that cross each other, and the
// page says which answer counts (Quillo's FEEDBACK132.md, Q-2170). The page polls 700 ms after
// each answer, so a second Run pressed as a poll answers has the next poll's call begin 700 ms
// into its own wait: the times below are set around that.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = process.env.PLAY_SITE;
const PORT = Number(process.env.PLAY_STANDIN || 0);
const skip = SITE && PORT ? false : "PLAY_SITE and PLAY_STANDIN are not set";
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const WAIT = Number(process.env.PLAY_WAIT_MS || 30000);

// ---- the stand-in runner: /run, /log and /stop as play/runner answers them ------------------

const runner = { runMs: 50, logMs: 50, refuse: null, fail: 0, endAfter: 0, sessions: new Map(), runs: 0, seen: [], current: null };
function reset(over = {}) {
  Object.assign(runner, { runMs: 50, logMs: 50, refuse: null, fail: 0, endAfter: 0, current: null }, over);
  runner.sessions.clear();
  runner.runs = 0;
  runner.seen.length = 0;
}
const standIn = createServer(async (req, res) => {
  const url = new URL(req.url, "http://stand-in");
  let body = "";
  for await (const part of req) body += part;
  const say = (status, value) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(value)); };
  if (!/^Bearer \S+/.test(req.headers.authorization || "")) return say(401, { error: "no secret" });
  if (req.method === "POST" && url.pathname === "/run") {
    runner.seen.push({ what: "run", at: Date.now() });
    await sleep(runner.runMs);
    if (runner.refuse) return say(400, { error: runner.refuse });
    // One sandbox a visitor: the one going ends, and says so.
    const old = runner.current && runner.sessions.get(runner.current);
    if (old && old.running) { old.running = false; old.lines.push("[stopped: a newer run took its place]"); }
    const id = randomBytes(16).toString("hex");
    const k = ++runner.runs;
    runner.sessions.set(id, { k, lines: [`run ${k} line 0`], running: true, exit: null, polls: 0 });
    runner.current = id;
    return say(200, { session: id, host: "stand-in.invalid", enter: "about:blank", log: [{ n: 0, text: `run ${k} line 0` }], next: 1, running: true, exit: null });
  }
  if (req.method === "GET" && url.pathname === "/log") {
    const id = url.searchParams.get("session"), from = Number(url.searchParams.get("after") || 0);
    const s = runner.sessions.get(id);
    // Whether this one fails is settled as it comes in: one already on its way is not it.
    const failing = runner.fail > 0;
    if (failing) runner.fail--;
    runner.seen.push({ what: "log", run: s ? s.k : 0, after: from, at: Date.now(), failing });
    await sleep(runner.logMs);
    if (failing) return say(503, { error: "busy" });
    if (!s) return say(404, { error: "no such session" });
    if (s.running) {
      s.polls++;
      s.lines.push(`run ${s.k} line ${s.lines.length}`);
      if (runner.endAfter && s.polls >= runner.endAfter) { s.running = false; s.exit = 0; }
    }
    return say(200, { lines: s.lines.slice(from).map((text, i) => ({ n: from + i, text })), next: s.lines.length, running: s.running, exit: s.exit });
  }
  if (req.method === "POST" && url.pathname === "/stop") {
    const s = runner.sessions.get(JSON.parse(body || "{}").session);
    runner.seen.push({ what: "stop", run: s ? s.k : 0, at: Date.now() });
    if (s) s.running = false;
    return say(200, {});
  }
  say(404, { error: "no such path" });
});
const logsOf = (k) => runner.seen.filter((x) => x.what === "log" && x.run === k).length;

// ---- one Chrome, over its debugging socket ---------------------------------------------------

const CHROME = process.env.CHROME || {
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
}[process.platform] || "google-chrome";
let chrome, profile, ws, nextId = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((ok) => { const n = ++nextId; waiting.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  assert.equal(r.result?.exceptionDetails, undefined, `the page threw: ${JSON.stringify(r.result?.exceptionDetails)}`);
  return r.result?.result?.value;
}
async function until(what, said, ms = WAIT) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const v = await what(); if (v) return v; }
  assert.fail(`waited ${ms} ms for ${said}`);
}

before(async () => {
  if (skip) return;
  await new Promise((ok) => standIn.listen(PORT, "127.0.0.1", ok));
  profile = mkdtempSync(join(tmpdir(), "play-page-"));
  // Port 0: Chrome picks a free one and writes it in its profile.
  chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions", "about:blank"], { stdio: "ignore" });
  const file = join(profile, "DevToolsActivePort");
  await until(() => existsSync(file) && readFileSync(file, "utf8").includes("\n"), "Chrome to start", 4 * WAIT);
  const port = Number(readFileSync(file, "utf8").split("\n")[0]);
  const page = await until(() => fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === "page"), () => null), "Chrome's page", 2 * WAIT);
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
  await send("Page.enable");
});
after(async () => {
  if (skip) return;
  ws?.close();
  chrome?.kill("SIGTERM");
  await new Promise((ok) => (chrome && chrome.exitCode === null ? chrome.once("exit", ok) : ok()));
  standIn.close();
  standIn.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
});

// ---- the page --------------------------------------------------------------------------------

// A page of its own for each test, with the editor in and Run ready.
async function open(over) {
  reset(over);
  await send("Page.navigate", { url: "about:blank" });
  await send("Page.navigate", { url: `${SITE}/play/` });
  await until(() => ev(`!!document.querySelector(".play-run") && !document.querySelector(".play-run").disabled && !!document.querySelector(".cm-content")`), "the playground");
  await sleep(300);
}
const page = () => ev(`(() => {
  const text = (s) => document.querySelector(s)?.textContent ?? "";
  return { button: text(".play-run").trim(), note: text(".play-note"), log: text(".play-log").split("\\n").filter(Boolean),
    stop: [...document.querySelectorAll(".play-bar button")].some((b) => b.textContent.trim() === "Stop"),
    tab: [...document.querySelectorAll("button[role=tab]")].find((b) => b.getAttribute("aria-selected") === "true")?.textContent.trim().replace(/[0-9]+$/, "") ?? "",
    empty: text(".play-empty").trim(), frame: !!document.querySelector(".play-frame") };
})()`);
const press = (name) => ev(`(() => { const b = [...document.querySelectorAll(".play-bar button")].find((b) => b.textContent.trim() === ${JSON.stringify(name)}); if (!b) return false; b.click(); return true; })()`);
// Presses Run again in the page as soon as the output next changes: as a poll has answered.
const runAsAPollAnswers = () => ev(`new Promise((ok) => {
  const log = document.querySelector(".play-log"), had = log.textContent;
  const o = new MutationObserver(() => { if (log.textContent !== had) { o.disconnect(); document.querySelector(".play-run").click(); ok(true); } });
  o.observe(log, { childList: true, subtree: true, characterData: true });
})`);
// The run's lines in the output, as numbers: `run 2 line 0`, `run 2 line 1`...
const linesOf = (log, k) => log.filter((l) => l.startsWith(`run ${k} line `)).map((l) => Number(l.slice(`run ${k} line `.length)));
const inOrder = (ns) => ns.every((n, i) => n === i);

async function firstRun() {
  assert.equal(await press("Run"), true);
  await until(() => logsOf(1) >= 2, "the first run's polls");
  const p = await page();
  assert.equal(p.button, "Run again");
  assert.equal(p.stop, true);
}

// Both orders the two calls can end in. Before the fix each left the page on the first run: its
// session kept, "Run" beside a program still going, the first run's last line in the output.
for (const [name, runMs, logMs] of [
  ["the poll begun meanwhile answers first", 1300, 50],
  ["the poll begun meanwhile answers after the new run has", 1000, 700],
]) {
  test(`a second Run takes over: ${name}`, { skip }, async () => {
    await open();
    await firstRun();
    Object.assign(runner, { runMs, logMs });
    await runAsAPollAnswers();
    await until(() => logsOf(2) >= 3, "the second run's polls");
    const before = logsOf(1);
    await sleep(2 * (700 + logMs) + 500);
    const p = await page();
    assert.equal(logsOf(1), before, "the first run is still polled");
    assert.equal(p.button, "Run again");
    assert.equal(p.stop, true);
    assert.equal(p.note, "");
    assert.deepEqual(linesOf(p.log, 1), [], "the first run's lines are still shown");
    assert.ok(linesOf(p.log, 2).length >= 3 && inOrder(linesOf(p.log, 2)), `the second run's lines: ${p.log.join(" | ")}`);
    assert.equal(p.frame, true, "the preview shows no page");
    assert.equal(await press("Stop"), true);
  });
}

test("a second Run that is refused leaves the first going, with no line twice", { skip }, async () => {
  await open();
  await firstRun();
  // Pressed while a poll is on its way: that poll's answer is the first run's, and counts.
  Object.assign(runner, { runMs: 100, logMs: 600, refuse: "no room for another sandbox now" });
  const polls = logsOf(1);
  await until(() => logsOf(1) > polls, "a poll on its way");
  assert.equal(await press("Run again"), true);
  await until(async () => (await page()).note !== "", "the refusal");
  runner.refuse = null;
  runner.logMs = 50;
  const then = logsOf(1);
  await until(() => logsOf(1) >= then + 3, "the first run's polls going on");
  const p = await page();
  assert.match(p.note, /no room for another sandbox now/);
  assert.equal(p.button, "Run again");
  assert.equal(runner.runs, 1);
  assert.ok(inOrder(linesOf(p.log, 1)), `a line is shown twice or missed: ${p.log.join(" | ")}`);
  assert.ok(linesOf(p.log, 1).length >= 5);
  assert.equal(await press("Stop"), true);
});

test("Stop ends the run and its loop", { skip }, async () => {
  await open();
  await firstRun();
  assert.equal(await press("Stop"), true);
  await until(() => runner.seen.some((x) => x.what === "stop" && x.run === 1), "the stop");
  await sleep(300);
  const polls = logsOf(1);
  await sleep(1800);
  const p = await page();
  assert.equal(logsOf(1), polls, "a stopped run is still polled");
  assert.equal(p.button, "Run");
  assert.equal(p.stop, false);
});

test("a program that ends by itself: the loop ends, and its exit code is shown", { skip }, async () => {
  await open({ endAfter: 3 });
  assert.equal(await press("Run"), true);
  await until(async () => (await page()).button === "Run" && logsOf(1) >= 3, "the program's end");
  const polls = logsOf(1);
  await sleep(1800);
  const p = await page();
  assert.equal(logsOf(1), polls, "an ended run is still polled");
  assert.equal(polls, 3);
  assert.ok(inOrder(linesOf(p.log, 1)) && linesOf(p.log, 1).length === 4, p.log.join(" | "));
  assert.match(p.log.at(-1), /the program stopped, exit code 0/);
  assert.equal(p.stop, false);
});

test("a poll the runner does not answer is tried again 2 s later, and no line is lost", { skip }, async () => {
  await open();
  await firstRun();
  runner.fail = 1;
  const logs = () => runner.seen.filter((x) => x.what === "log");
  const at = await until(() => logs().findIndex((x) => x.failing) + 1, "the poll that fails") - 1;
  await until(() => logs().length > at + 1, "the poll after it");
  const gap = logs()[at + 1].at - logs()[at].at;
  assert.ok(gap >= 1900, `tried again after ${gap} ms`);
  assert.equal(logs()[at + 1].after, logs()[at].after, "the poll after a failed one asks from another place");
  await until(() => logs().length > at + 4, "the polls going on");
  const p = await page();
  assert.equal(p.button, "Run again");
  assert.equal(p.note, "");
  assert.ok(inOrder(linesOf(p.log, 1)), p.log.join(" | "));
  assert.equal(await press("Stop"), true);
});

test("a poll that does not reach the site is an error value: tried again, and the loop goes on", { skip }, async () => {
  await open();
  await firstRun();
  const logs = () => runner.seen.filter((x) => x.what === "log").length;
  await send("Network.enable");
  try {
    await send("Network.setBlockedURLs", { urls: ["*/_quillo/rpc/play_log*"] });
    // A poll on its way has answered by then; those after it do not leave the browser.
    await sleep(1500);
    const then = logs();
    await sleep(2500);
    assert.equal(logs(), then, "a blocked poll reached the runner");
    const held = await page();
    assert.equal(held.button, "Run again", "one poll lost ended the run on the page");
    assert.equal(held.note, "");
    await send("Network.setBlockedURLs", { urls: [] });
    await until(() => logs() >= then + 3, "the polls going on");
    const p = await page();
    assert.equal(p.button, "Run again");
    assert.ok(inOrder(linesOf(p.log, 1)), p.log.join(" | "));
    assert.equal(await press("Stop"), true);
  } finally {
    await send("Network.setBlockedURLs", { urls: [] });
    await send("Network.disable");
  }
});

test("a session the runner no longer has: the run is over, and the page says so", { skip }, async () => {
  await open();
  await firstRun();
  runner.sessions.clear();
  await until(async () => (await page()).button === "Run", "the run's end");
  const polls = runner.seen.filter((x) => x.what === "log").length;
  await sleep(1800);
  const p = await page();
  assert.equal(runner.seen.filter((x) => x.what === "log").length, polls, "a gone session is still polled");
  assert.equal(p.stop, false);
  assert.equal(p.frame, false);
  assert.match(p.empty, /The program has stopped/);
});
