// The playground's examples, run as its sandbox runs them (quillo run --watch --listen
// unix:app.sock main.qwe, in a folder of their own), and the line the page reads to know a
// program has no pages (play.qwe's play_pageless): that quillo says it in those words, for
// a program of no routes only.
//
//   node --test play/test/examples.test.mjs            (the quillo on PATH)
//   QUILLO=~/.cargo/bin/quillo-0.8.1 node --test ...   (another, such as the live one)
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const QUILLO = process.env.QUILLO ?? "quillo";
const ROOT = new URL("../../", import.meta.url);
const EXAMPLES = new URL("../examples/", import.meta.url);

// play.qwe's prefix, taken from play_pageless itself, so this test and the page agree.
const PAGE = readFileSync(new URL("play.qwe", ROOT), "utf8");
const PREFIXES = [...(PAGE.match(/^fn play_pageless\(lines: list\) -> bool = .*$/m)?.[0] ?? "").matchAll(/starts_with\(l, "([^"]+)"\)/g)].map((m) => m[1]);
const pagelessLine = (l) => PREFIXES.some((p) => l.startsWith(p));
const pageless = (lines) => lines.some(pagelessLine);

// Runs `files` in a folder of their own until quillo says it is watching (or 15 s), then
// stops it; gives every line it wrote, stdout and stderr in one list.
async function run(files) {
  const dir = mkdtempSync(join(tmpdir(), "play-ex-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  const child = spawn(QUILLO, ["run", "--watch", "--listen", "unix:app.sock", "--trust-proxy", "127.0.0.1", "main.qwe"], {
    cwd: dir,
    env: { ...process.env, QUILLO_JIT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  try {
    await new Promise((ok, no) => {
      const deadline = setTimeout(() => no(new Error(`no "watching for changes" in 15 s:\n${out}`)), 15000);
      const seen = (d) => {
        out += d;
        if (/watching for changes/.test(out)) { clearTimeout(deadline); ok(); }
      };
      child.stdout.on("data", seen);
      child.stderr.on("data", seen);
      child.on("exit", (code) => { clearTimeout(deadline); no(new Error(`quillo stopped (${code}):\n${out}`)); });
      child.on("error", (e) => { clearTimeout(deadline); no(e); });
    });
    // what is printed after "watching" (nothing, today) has a moment to come
    await new Promise((ok) => setTimeout(ok, 200));
  } finally {
    child.removeAllListeners("exit");
    const gone = new Promise((ok) => child.once("exit", ok));
    child.kill("SIGTERM");
    const hard = setTimeout(() => child.kill("SIGKILL"), 3000);
    await gone;
    clearTimeout(hard);
    rmSync(dir, { recursive: true, force: true });
  }
  return out.split("\n").map((l) => l.trimEnd()).filter((l) => l !== "");
}

const example = (slug) => ({ "main.qwe": readFileSync(new URL(`${slug}/main.qwe`, EXAMPLES), "utf8") });
// The examples of the language alone: no route, so no page.
const LANGUAGE_ONLY = ["empty", "basics"];

// Two since the playground runs the site's Quillo: 0.8.10 gave a program with nothing to answer
// over HTTP words of its own (Quillo's FEEDBACK72.md, Q-1011), and the page read only the older.
test("play.qwe's play_pageless has the prefixes this test reads", () => {
  assert.deepEqual(PREFIXES, ["quillo: nothing to serve over HTTP", "quillo: 0 routes listening on "]);
});

test("each prefix is taken at a line's start only, and a line of routes is not one", () => {
  assert.ok(pagelessLine("quillo: nothing to serve over HTTP; health and metrics listening on unix:/work/app.sock"));
  assert.ok(pagelessLine("quillo: 0 routes listening on unix:/work/app.sock"));
  for (const l of ["quillo: 10 routes listening on unix:/work/app.sock", "quillo: 1 route listening on unix:/work/app.sock", "", "x quillo: nothing to serve over HTTP", "quillo: nothing", "Quillo: 0 routes listening on x"]) {
    assert.ok(!pagelessLine(l), l);
  }
});

test("a program with a server fn and no route has no page either", async () => {
  const lines = await run({ "main.qwe": 'server fn hi() {\n    return "hi"\n}\n' });
  assert.ok(pageless(lines), lines.join("\n"));
});

test("the Empty example prints, and has no pages", async () => {
  const lines = await run(example("empty"));
  assert.ok(lines.includes("Hello, Quillo!"), lines.join("\n"));
  assert.ok(pageless(lines), lines.join("\n"));
  assert.ok(!lines.some((l) => / error: /.test(l)), lines.join("\n"));
});

test("the examples with pages are not taken for programs without", async () => {
  for (const slug of readdirSync(EXAMPLES).filter((s) => !LANGUAGE_ONLY.includes(s))) {
    const lines = await run(example(slug));
    assert.ok(lines.some((l) => /^quillo: \d+ routes? listening on unix:/.test(l)), `${slug}:\n${lines.join("\n")}`);
    assert.ok(!pageless(lines), `${slug}:\n${lines.join("\n")}`);
  }
});

test("one route, and ten (which ends in a 0), are pages", async () => {
  const one = await run({ "main.qwe": 'route GET / = "hi"\n' });
  assert.ok(one.some((l) => l.startsWith("quillo: 1 route listening on ")), one.join("\n"));
  assert.ok(!pageless(one), one.join("\n"));
  const routes = Array.from({ length: 10 }, (_, i) => `route GET /p${i} = "${i}"`).join("\n");
  const ten = await run({ "main.qwe": routes + "\n" });
  assert.ok(ten.some((l) => l.startsWith("quillo: 10 routes listening on ")), ten.join("\n"));
  assert.ok(!pageless(ten), ten.join("\n"));
});

test("a program that fails as it loads is not taken for one with no pages: it waits for a fix", async () => {
  const lines = await run({ "main.qwe": 'print("a")\nlet x = nope\n' });
  assert.ok(lines.some((l) => /main\.qwe:2: .*error/.test(l)), lines.join("\n"));
  assert.ok(!pageless(lines), lines.join("\n"));
});

test("a program of no routes that prints a lot still says it, after what it printed", async () => {
  const lines = await run({ "main.qwe": 'for i in 0..500 { print(`line ${i}`) }\n' });
  const said = lines.findIndex(pagelessLine);
  assert.ok(said > lines.indexOf("line 499") && lines.indexOf("line 499") >= 0, lines.join("\n"));
});

// What Basics prints, line by line: its comments say what each part does, and this holds it
// to them (27 takes 111 steps; push and set leave the list and the map as they were).
const BASICS = `-- let --
Ada wrote the first program in 1843
count is 3
-- maps --
Ada
1815
no email
["name", "born", "city"]
false
Ada Lovelace
apples: 3
pears: 5
-- lists --
5
1
4
[5, 3, 8, 1, 9]
[5, 3, 8, 1, 10, 11]
[1, 3, 5, 8]
[1, 8, 3, 5]
[3, 8]
17
8
true
a-b-c
-- conditions --
warm
t-shirt
no nickname
-- match --
zero
a negative number
a positive number
a greeting
the text "Quillo"
an empty list
1, then 2 more
a point at 3,4
something else
-- for --
apple
pear
fig
round 0
round 1
round 2
[1, 4, 9, 16, 25]
-- while --
27 reaches 1 in 111 steps
-- pipes --
apple, banana, kiwi, pear
[4, 16, 36, 64, 100]
220
best: Ann with 91
total: 254`;

test("the Basics example prints what its comments say, and has no pages", async () => {
  const lines = await run(example("basics"));
  assert.deepEqual(lines.filter((l) => !l.startsWith("quillo: ")), BASICS.split("\n"));
  assert.ok(pageless(lines), lines.join("\n"));
});

test("every example passes quillo check with no warning", () => {
  for (const slug of readdirSync(EXAMPLES)) {
    const dir = new URL(`${slug}/`, EXAMPLES);
    const r = spawnSync(QUILLO, ["check", "main.qwe"], { cwd: dir, encoding: "utf8", timeout: 30000 });
    const said = (r.stdout + r.stderr).trim();
    assert.equal(r.status, 0, `${slug}: ${said}`);
    assert.match(said, /^main\.qwe: ok \(/, `${slug}: ${said}`);
    assert.doesNotMatch(said, /warning/, `${slug}: ${said}`);
  }
});

test("the language-only examples have no route, and the others have one", () => {
  for (const slug of readdirSync(EXAMPLES)) {
    const text = example(slug)["main.qwe"];
    assert.equal(/^route /m.test(text), !LANGUAGE_ONLY.includes(slug), slug);
  }
});

test("every example's folder holds a main.qwe", () => {
  for (const slug of readdirSync(EXAMPLES)) assert.ok(example(slug)["main.qwe"].length > 0, slug);
  for (const slug of readdirSync(EXAMPLES)) assert.ok(PAGE.includes(`play_example("${slug}", `), `${slug} is in PLAY_EXAMPLES`);
});
