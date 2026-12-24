// The Paid packages guide's test vectors (guides/paid-packages.md, "Test vectors"), checked the
// way a vendor's license server would make them: with Node's own Ed25519 and JSON, and no code
// of Quillo's. `node --test tools/lease-vectors.test.mjs`. (Quillo's FEEDBACK121, Q-1953.)
//
// The closed vault crate holds the same two answers in a test of its own, so the page, the
// vault and an independent writer agree on the bytes, or one of the two tests fails.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";

const guide = fs.readFileSync(new URL("../guides/paid-packages.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");

// The fields the guide names, written out here a second time on purpose: the test fails when the
// page and this list part ways.
const FIELDS = ["lease_id", "license_hash", "vendor", "product", "kind", "version_range", "limits", "machine", "issued", "expires", "grace_secs", "on_refusal", "key_share"];

// A section of the guide: from its heading to the next heading of the same or a higher level.
function section(title) {
    const lines = guide.split("\n");
    const at = lines.findIndex((l) => /^#{3,4} /.test(l) && l.replace(/^#+ /, "").startsWith(title));
    assert.notEqual(at, -1, `the guide has a section "${title}"`);
    const level = lines[at].match(/^#+/)[0].length;
    let end = lines.length;
    for (let i = at + 1; i < lines.length; i++) {
        const m = lines[i].match(/^(#+) /);
        if (m && m[1].length <= level) { end = i; break; }
    }
    return lines.slice(at + 1, end).join("\n");
}

// The first fenced block of a kind in a text.
function block(text, kind) {
    const m = text.match(new RegExp("```" + kind + "\\n([\\s\\S]*?)\\n```"));
    assert.ok(m, `a ${kind} block`);
    return m[1];
}

// The value in a two-column table row that starts with `label`.
function row(text, label) {
    const line = text.split("\n").find((l) => l.startsWith("| " + label));
    assert.ok(line, `a row "${label}"`);
    return line.split("|")[2].trim().replace(/^`|`$/g, "");
}

// What a server signs: the first line, then the lease's text as it is sent.
const signedBytes = (text) => "quillo-lease-v2\n" + text;

const unb64 = (s) => Buffer.from(s.replaceAll("-", "+").replaceAll("_", "/"), "base64");
const b64url = (b) => Buffer.from(b).toString("base64url");
const privateOf = (seed) => crypto.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
const publicOf = (raw) => crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]), format: "der", type: "spki" });

const keys = section("Test vectors");
const seed = Buffer.from(row(keys, "Private key (seed), hex"), "hex");
const publicRaw = Buffer.from(row(keys, "Public key, hex"), "hex");

test("the key of the vectors is one key, said three ways", () => {
    assert.equal(seed.length, 32);
    assert.equal(publicRaw.length, 32);
    // The public half of the seed is the public key given, in hex and as the catalog holds it.
    const made = crypto.createPublicKey(privateOf(seed)).export({ format: "der", type: "spki" }).subarray(-32);
    assert.deepEqual(made, publicRaw);
    assert.equal(row(keys, "Public key as the catalog holds it"), b64url(publicRaw));
});

test("the lease's tables name the fields of the answer and of the lease", () => {
    const names = [];
    for (const line of section("The lease").split("\n")) {
        const m = line.match(/^\| (`[a-z_]+`(?:, `[a-z_]+`)*) \|/);
        if (m) names.push(...m[1].split(", ").map((n) => n.replaceAll("`", "")));
    }
    assert.deepEqual(names, ["format", "lease", "signature", ...FIELDS]);
});

test("the guide's JavaScript makes the first vector", async () => {
    const code = block(section("What the signature covers"), "js").replace(/^import .*\n/, "");
    const { lease } = JSON.parse(block(section("Vector 1:"), "json"));
    const answer = new Function("crypto", code + "\nreturn answer;")(crypto)(JSON.parse(lease), privateOf(seed));
    assert.deepEqual(JSON.parse(answer), JSON.parse(block(section("Vector 1:"), "json")));
});

for (const n of [1, 2]) {
    test(`vector ${n}: the bytes, the signature, and what does not pass`, () => {
        const section_ = section(`Vector ${n}:`);
        const answer = JSON.parse(block(section_, "json"));
        const published = block(section_, "text");
        assert.deepEqual(Object.keys(answer).sort(), ["format", "lease", "signature"]);
        assert.equal(answer.format, 2);
        // The bytes made from the answer are the bytes on the page.
        const bytes = signedBytes(answer.lease);
        assert.equal(bytes, published);
        assert.ok(!published.endsWith("\n") && published.split("\n").length === 2, "two lines, no newline at the end");
        // The lease holds every field the guide names.
        const lease = JSON.parse(answer.lease);
        for (const k of FIELDS) assert.ok(k in lease, `the lease has ${k}`);
        assert.equal(unb64(lease.key_share).length, 32);
        // The signature on the page is the one this key gives for them, and it checks.
        const signature = unb64(answer.signature);
        assert.equal(signature.length, 64);
        assert.equal(b64url(crypto.sign(null, Buffer.from(bytes, "utf8"), privateOf(seed))), answer.signature);
        assert.ok(crypto.verify(null, Buffer.from(bytes, "utf8"), publicOf(publicRaw), signature));

        // The same lease written out again, or under another first line, does not check.
        const not = {
            spaced: signedBytes(answer.lease.replace(":", ":  ")),
            reordered: signedBytes(JSON.stringify(Object.fromEntries(Object.entries(lease).reverse()))),
            newlineAtEnd: bytes + "\n",
            noFirstLine: answer.lease,
            crlf: "quillo-lease-v2\r\n" + answer.lease,
            formatOne: "quillo-lease-v1\n" + answer.lease,
            later: signedBytes(answer.lease.replace("1796000000", "1796000001")),
        };
        for (const [name, other] of Object.entries(not)) {
            assert.notEqual(other, bytes, name);
            assert.ok(!crypto.verify(null, Buffer.from(other, "utf8"), publicOf(publicRaw), signature), `${name} must not check`);
        }
    });
}

test("the second vector holds what the first does not", () => {
    const one = JSON.parse(block(section("Vector 1:"), "json")).lease;
    const two = JSON.parse(block(section("Vector 2:"), "json")).lease;
    // The first is JSON.stringify's own text; the second is not.
    assert.equal(JSON.stringify(JSON.parse(one)), one);
    assert.notEqual(JSON.stringify(JSON.parse(two)), two);
    assert.match(two, /^[\x00-\x7f]*$/);
    assert.ok(two.includes("\\u00c9") && two.includes(': '));
    // Letters outside ASCII, a quote, a slash, a tab, a backslash: all in the tier.
    for (const mark of ["\u00c9", "\u65e5", '"', "/", "\t", "\\"]) assert.ok(JSON.parse(two).limits.tier.includes(mark), JSON.stringify(mark));
    assert.equal(Object.keys(JSON.parse(two))[0], "key_share");
    assert.ok("note" in JSON.parse(two));
});
