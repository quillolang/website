// CI for the plugin catalog: the plugins a push changed are built and their examples run with
// the released Quillo this site runs, on Linux, macOS and Windows. Before this the catalog was
// built and run on macOS only (FEEDBACK120.md, Q-1930; branch main).
//
//   node tools/ci-plugins.mjs
//
// What it reads from the environment:
//   SLUGS      plugins to test, separated by spaces or commas; empty for those changed
//   BASE_SHA   the commit before the change; with HEAD_SHA, the plugins changed between them
//   HEAD_SHA   the commit tested
//   QUILLO     a binary to use in place of the release (a local run)
//
// The binary is the release named by QUILLO_VERSION in main.qwe. Its manifest, SHA256SUMS, must
// carry both of the project's signatures (Ed25519 and ML-DSA-65, the keys in keys/), and the
// archive must have the manifest's SHA-256: a download that fails either check is not run.
// A release from 0.9.4 is held to the releases' own two keys, an earlier one to the two that
// signed it then, which are the plugin catalog's (`releaseKeys`).
//
// A plugin named here that catalog.json does not hold is a failure, and so is a count of tests
// passed that is not the count asked for: nothing is skipped without saying so.
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fail = (m) => { console.error(`ci-plugins: ${m}`); process.exit(1); };

// With no plugin changed (the runner or this file was), these are run: the post-quantum set and
// hpke, which build on all three systems.
export const SMOKE = ["hpke", "hpke_pq", "hybrid_sign", "ml_dsa", "ml_kem", "slh_dsa"];

/// The plugins named by a list of changed paths: `plugins/<slug>.qwer` and `plugins/<slug>.qwe`.
export function changedSlugs(paths) {
    const slugs = new Set();
    for (const p of paths) {
        const m = /^plugins\/([a-z0-9_]+)\.(qwer|qwe)$/.exec(p.trim());
        if (m) slugs.add(m[1]);
    }
    return [...slugs].sort();
}

/// The plugins of a `SLUGS` value. A name that is not a slug's letters is refused, not passed on.
export function namedSlugs(text) {
    const names = text.split(/[\s,]+/).filter((s) => s !== "");
    const bad = names.find((s) => !/^[a-z0-9_]+$/.test(s));
    if (bad !== undefined) throw new Error(`"${bad}" is not a plugin's name (lower-case letters, digits and _)`);
    return [...new Set(names)].sort();
}

/// The release's archive for a machine, or null where there is none.
export function assetFor(version, platform, arch) {
    const cpu = { x64: "x86_64", arm64: "aarch64" }[arch];
    const os = { linux: "unknown-linux-gnu", darwin: "apple-darwin", win32: "pc-windows-msvc" }[platform];
    if (!cpu || !os || (platform === "win32" && cpu !== "x86_64")) return null;
    return `quillo-v${version}-${cpu}-${os}${platform === "win32" ? ".zip" : ".tar.gz"}`;
}

/// The SHA-256 a manifest gives for a file, or null.
export function manifestHash(manifest, name) {
    for (const line of manifest.split("\n")) {
        const m = /^([0-9a-f]{64}) {2}(\S+)$/.exec(line);
        if (m && m[2] === name) return m[1];
    }
    return null;
}

/// Whether both signatures of a manifest hold. Each is base64 on one line, as the release has it.
export function signed(manifest, edSig, mlSig, edKey, mlKey) {
    const sig = (text) => Buffer.from(text.trim(), "base64");
    return crypto.verify(null, manifest, crypto.createPublicKey(edKey), sig(edSig))
        && crypto.verify(null, manifest, crypto.createPublicKey(mlKey), sig(mlSig));
}

// The two key files in keys/ a release of `version` is signed with: the releases' own from
// 0.9.4, and before that the catalog's, which signed both (Quillo's FEEDBACK117.md, Q-1873 and
// Q-1874, the decision of 2026-12-15). A version that is not three numbers has no keys.
export function releaseKeys(version) {
    const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
    if (!m) return null;
    const [major, minor, patch] = m.slice(1).map(Number);
    const own = major > 0 || minor > 9 || (minor === 9 && patch >= 4);
    return own ? ["quillo-release-ed25519.pem", "quillo-release-mldsa65.pem"] : ["quillo-ed25519.pem", "quillo-mldsa65.pem"];
}

async function get(url) {
    const r = await fetch(url);
    if (!r.ok) fail(`${url} answered ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
}

async function releasedQuillo() {
    const src = readFileSync(join(root, "main.qwe"), "utf8");
    const version = /^let QUILLO_VERSION = "(\d+\.\d+\.\d+)"$/m.exec(src)?.[1];
    if (!version) fail("main.qwe has no `let QUILLO_VERSION = \"X.Y.Z\"` line");
    const name = assetFor(version, process.platform, process.arch);
    if (!name) fail(`no release of Quillo for ${process.platform} ${process.arch}`);
    const base = `https://github.com/quillolang/quillo/releases/download/v${version}/`;
    const [manifest, edSig, mlSig, archive] = await Promise.all(["SHA256SUMS", "SHA256SUMS.sig", "SHA256SUMS.mldsa.sig", name].map((f) => get(base + f)));
    const [edKey, mlKey] = releaseKeys(version).map((f) => readFileSync(join(root, "keys", f)));
    if (!signed(manifest, edSig.toString(), mlSig.toString(), edKey, mlKey)) fail(`the manifest of ${version} does not carry both signatures`);
    const want = manifestHash(manifest.toString(), name);
    const got = crypto.createHash("sha256").update(archive).digest("hex");
    if (want !== got) fail(`${name} has SHA-256 ${got}; the signed manifest says ${want}`);
    const dir = join(process.env.RUNNER_TEMP ?? tmpdir(), `quillo-${version}-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    writeFileSync(file, archive);
    // Windows' own tar (bsdtar) reads a zip; the one first on a runner's PATH may be Git's, which
    // does not. PowerShell's Expand-Archive failed there: Windows PowerShell started from
    // PowerShell 7 loads the other's module.
    if (process.platform === "win32") execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", file, "-C", dir], { stdio: "inherit" });
    else execFileSync("tar", ["-xzf", file, "-C", dir], { stdio: "inherit" });
    const bin = join(dir, name.replace(/\.(zip|tar\.gz)$/, ""), process.platform === "win32" ? "quillo.exe" : "quillo");
    if (!existsSync(bin)) fail(`${name} holds no ${bin}`);
    return bin;
}

function chosen() {
    const env = process.env;
    if ((env.SLUGS ?? "").trim() !== "") return { slugs: namedSlugs(env.SLUGS), why: "named" };
    const zero = /^0*$/;
    if (env.BASE_SHA && env.HEAD_SHA && !zero.test(env.BASE_SHA)) {
        let out;
        try { out = execFileSync("git", ["diff", "--name-only", env.BASE_SHA, env.HEAD_SHA, "--", "plugins"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }
        catch (e) { throw new Error(`cannot list what changed between ${env.BASE_SHA} and ${env.HEAD_SHA} (name the plugins in SLUGS): ${String(e.stderr ?? e.message).trim()}`); }
        const slugs = changedSlugs(out.split("\n"));
        if (slugs.length) return { slugs, why: `changed between ${env.BASE_SHA.slice(0, 7)} and ${env.HEAD_SHA.slice(0, 7)}` };
    }
    return { slugs: SMOKE, why: "no plugin changed: the usual six" };
}

async function main() {
    let pick;
    try { pick = chosen(); } catch (e) { fail(e.message); }
    const catalog = new Set(JSON.parse(readFileSync(join(root, "plugins", "catalog.json"), "utf8")).map((p) => p.slug));
    const unknown = pick.slugs.filter((s) => !catalog.has(s));
    if (unknown.length) fail(`not in plugins/catalog.json: ${unknown.join(", ")}`);
    const quillo = process.env.QUILLO ?? await releasedQuillo();
    const said = spawnSync(quillo, ["--version"], { encoding: "utf8" });
    if (said.status !== 0) fail(`${quillo} --version failed: ${said.error?.message ?? said.stderr}`);
    console.log(`${said.stdout.trim()} on ${process.platform} ${process.arch}`);
    console.log(`${pick.slugs.length} plugin${pick.slugs.length === 1 ? "" : "s"} (${pick.why}): ${pick.slugs.join(" ")}\n`);
    const run = spawnSync(process.execPath, [join(root, "plugins", "test.mjs"), ...pick.slugs], { cwd: root, env: { ...process.env, QUILLO: quillo }, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
    process.stdout.write(run.stdout ?? "");
    if (run.status !== 0) fail(`plugins/test.mjs ended with ${run.status ?? run.signal}`);
    const passed = Number(/^(\d+) passed, 0 failed$/m.exec(run.stdout)?.[1] ?? -1);
    if (passed !== pick.slugs.length) fail(`${pick.slugs.length} plugins were asked for and ${passed < 0 ? "no count" : passed} passed`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
