// Tests of tools/ci-plugins.mjs: `node --test tools/ci-plugins.test.mjs`. The keys here are made
// by the test; the project's own keys sign nothing in it.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SMOKE, assetFor, changedSlugs, manifestHash, namedSlugs, releaseKeys, signed } from "./ci-plugins.mjs";

test("the plugins of a list of changed paths", () => {
    assert.deepEqual(changedSlugs([]), []);
    assert.deepEqual(changedSlugs([""]), []);
    assert.deepEqual(changedSlugs(["plugins/ml_dsa.qwer"]), ["ml_dsa"]);
    // Both of a plugin's files are one plugin, and the list is in order.
    assert.deepEqual(changedSlugs(["plugins/zip.qwe", "plugins/hpke.qwer", "plugins/hpke.qwe", "plugins/zip.qwer"]), ["hpke", "zip"]);
    assert.deepEqual(changedSlugs(["plugins/base32.qwer\r"]), ["base32"]);
});

test("paths that are no plugin's are left out", () => {
    const not = ["plugins/README.md", "plugins/catalog.json", "plugins/test.mjs", "plugins/adsb_sample.txt", "plugins/standins/mqtt.mjs",
        "plugins/sub/x.qwer", "plugins.qwe", "main.qwe", "xplugins/a.qwer", "plugins/a.qwer.bak", "plugins/A.qwer", "plugins/a-b.qwer",
        "plugins/.qwer", "plugins/ü.qwer", "plugins/a.qwerx", "old/plugins/a.qwer"];
    assert.deepEqual(changedSlugs(not), []);
});

test("the plugins named by hand", () => {
    assert.deepEqual(namedSlugs(""), []);
    assert.deepEqual(namedSlugs("  \n "), []);
    assert.deepEqual(namedSlugs("hpke"), ["hpke"]);
    assert.deepEqual(namedSlugs(" ml_kem, hpke  ml_kem\thpke_pq,"), ["hpke", "hpke_pq", "ml_kem"]);
    assert.deepEqual(namedSlugs("a1 0"), ["0", "a1"]);
});

test("a name that is not a plugin's is refused", () => {
    for (const bad of ["../x", "a;b", "a b$(id)", "A", "a.qwer", "ü", "a/b", "--help", "a\u0000b", "`id`"]) {
        assert.throws(() => namedSlugs(bad), /is not a plugin's name/, bad);
    }
});

test("the release's archive for each machine", () => {
    assert.equal(assetFor("0.9.2", "linux", "x64"), "quillo-v0.9.2-x86_64-unknown-linux-gnu.tar.gz");
    assert.equal(assetFor("0.9.2", "linux", "arm64"), "quillo-v0.9.2-aarch64-unknown-linux-gnu.tar.gz");
    assert.equal(assetFor("0.9.2", "darwin", "arm64"), "quillo-v0.9.2-aarch64-apple-darwin.tar.gz");
    assert.equal(assetFor("0.9.2", "darwin", "x64"), "quillo-v0.9.2-x86_64-apple-darwin.tar.gz");
    assert.equal(assetFor("1.10.0", "win32", "x64"), "quillo-v1.10.0-x86_64-pc-windows-msvc.zip");
    // No release is made for these.
    assert.equal(assetFor("0.9.2", "win32", "arm64"), null);
    assert.equal(assetFor("0.9.2", "freebsd", "x64"), null);
    assert.equal(assetFor("0.9.2", "linux", "riscv64"), null);
});

test("a file's hash in the manifest", () => {
    const h = "a".repeat(64), g = "b".repeat(64);
    const manifest = `# quillo 0.9.2 release\n${h}  one.tar.gz\n${g}  two.zip\n`;
    assert.equal(manifestHash(manifest, "one.tar.gz"), h);
    assert.equal(manifestHash(manifest, "two.zip"), g);
    assert.equal(manifestHash(manifest, "three.zip"), null);
    assert.equal(manifestHash("", "one.tar.gz"), null);
    // A name is the whole name, and a line is the whole line.
    assert.equal(manifestHash(manifest, "one.tar"), null);
    assert.equal(manifestHash(manifest, "ne.tar.gz"), null);
    assert.equal(manifestHash(`${h} one.tar.gz\n`, "one.tar.gz"), null);
    assert.equal(manifestHash(`${h.slice(1)}  one.tar.gz\n`, "one.tar.gz"), null);
    assert.equal(manifestHash(`# ${h}  one.tar.gz\n`, "one.tar.gz"), null);
    assert.equal(manifestHash(`${h.toUpperCase()}  one.tar.gz\n`, "one.tar.gz"), null);
});

test("a manifest holds with both signatures and with nothing less", () => {
    const ed = crypto.generateKeyPairSync("ed25519"), ml = crypto.generateKeyPairSync("ml-dsa-65");
    const other = crypto.generateKeyPairSync("ed25519"), otherMl = crypto.generateKeyPairSync("ml-dsa-65");
    const pem = (k) => k.publicKey.export({ type: "spki", format: "pem" });
    const manifest = Buffer.from(`# a test\n${"c".repeat(64)}  x.zip\n`);
    const edSig = crypto.sign(null, manifest, ed.privateKey).toString("base64") + "\n";
    const mlSig = crypto.sign(null, manifest, ml.privateKey).toString("base64") + "\n";
    assert.equal(signed(manifest, edSig, mlSig, pem(ed), pem(ml)), true);
    // One byte changed, in the manifest or in either signature.
    const changed = Buffer.from(manifest); changed[changed.length - 2] ^= 1;
    assert.equal(signed(changed, edSig, mlSig, pem(ed), pem(ml)), false);
    const flip = (s) => { const b = Buffer.from(s.trim(), "base64"); b[0] ^= 1; return b.toString("base64"); };
    assert.equal(signed(manifest, flip(edSig), mlSig, pem(ed), pem(ml)), false);
    assert.equal(signed(manifest, edSig, flip(mlSig), pem(ed), pem(ml)), false);
    // Another key's signature, for either half; an empty one; an empty manifest signed is its own.
    assert.equal(signed(manifest, crypto.sign(null, manifest, other.privateKey).toString("base64"), mlSig, pem(ed), pem(ml)), false);
    assert.equal(signed(manifest, edSig, crypto.sign(null, manifest, otherMl.privateKey).toString("base64"), pem(ed), pem(ml)), false);
    assert.equal(signed(manifest, "", mlSig, pem(ed), pem(ml)), false);
    assert.equal(signed(manifest, edSig, "", pem(ed), pem(ml)), false);
    assert.equal(signed(Buffer.alloc(0), edSig, mlSig, pem(ed), pem(ml)), false);
});

test("a release's keys by its version", () => {
    const then = ["quillo-ed25519.pem", "quillo-mldsa65.pem"];
    const own = ["quillo-release-ed25519.pem", "quillo-release-mldsa65.pem"];
    for (const v of ["0.8.30", "0.9.0", "0.9.3", "0.0.0", "0.9.03"]) assert.deepEqual(releaseKeys(v), then, v);
    for (const v of ["0.9.4", "0.9.5", "0.9.10", "0.10.0", "0.10.3", "1.0.0", "2.3.1", "10.0.0"]) assert.deepEqual(releaseKeys(v), own, v);
    for (const v of ["", "0.9", "0.9.4.1", "v0.9.4", "0.9.x", "0.9.4 ", "latest", "0.9.-1"]) assert.equal(releaseKeys(v), null, JSON.stringify(v));
});

test("the four key files are there, and no two are one key", () => {
    const keys = join(dirname(fileURLToPath(import.meta.url)), "..", "keys");
    const files = [...releaseKeys("0.9.3"), ...releaseKeys("0.9.4")];
    const raw = files.map((f) => {
        assert.ok(existsSync(join(keys, f)), f);
        return crypto.createPublicKey(readFileSync(join(keys, f))).export({ type: "spki", format: "der" }).toString("base64");
    });
    assert.equal(new Set(raw).size, 4);
    assert.deepEqual(files.map((f) => crypto.createPublicKey(readFileSync(join(keys, f))).asymmetricKeyType), ["ed25519", "ml-dsa-65", "ed25519", "ml-dsa-65"]);
});

test("the usual six are plugins of the catalog", async () => {
    const { readFileSync } = await import("node:fs");
    const catalog = new Set(JSON.parse(readFileSync(new URL("../plugins/catalog.json", import.meta.url), "utf8")).map((p) => p.slug));
    assert.equal(SMOKE.length, 6);
    for (const s of SMOKE) assert.ok(catalog.has(s), s);
});
