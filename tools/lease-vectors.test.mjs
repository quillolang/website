// The Paid packages guide's test vectors (guides/paid-packages.md, "Test vectors"), checked the
// way a vendor's license server would make them: with Node's own Ed25519 and JSON, and no code
// of Quillo's. `node --test tools/lease-vectors.test.mjs`. (Quillo's FEEDBACK121, Q-1953.)
//
// The closed vault crate holds the same two leases in a test of its own, so the page, the
// vault and an independent writer agree on the bytes, or one of the two tests fails.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";

const guide = fs.readFileSync(new URL("../guides/paid-packages.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");

// The order the guide gives, written out here a second time on purpose: the test fails when the
// page and this list part ways.
const ORDER = ["format", "lease_id", "license_hash", "vendor", "product", "kind", "version_range", "limits", "machine", "issued", "expires", "grace_secs", "on_refusal", "key_share"];
const LIMITS = ["seats", "tier", "max_pages", "max_components"];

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

// What a server signs: the fourteen fields in order, the four limits always there.
function signedBytes(lease) {
    const out = {};
    for (const k of ORDER) {
        assert.ok(k in lease, `the lease has ${k}`);
        out[k] = lease[k];
    }
    out.limits = {};
    for (const k of LIMITS) out.limits[k] = lease.limits[k] ?? null;
    return "quillo-lease-v1\n" + JSON.stringify(out);
}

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

test("the lease's table names the fields in the order they are signed", () => {
    const names = [];
    for (const line of section("The lease").split("\n")) {
        const m = line.match(/^\| (`[a-z_]+`(?:, `[a-z_]+`)*) \|/);
        if (m) names.push(...m[1].split(", ").map((n) => n.replaceAll("`", "")));
    }
    assert.deepEqual(names, [...ORDER, "signature"]);
    // And the order of the four limits, as the section on the signature says it.
    const said = section("What the signature covers").match(/in the order (`[a-z_]+`(?:, `[a-z_]+`)*)/);
    assert.ok(said, "the order of the limits is said");
    assert.deepEqual(said[1].split(", ").map((n) => n.replaceAll("`", "")), LIMITS);
});

for (const n of [1, 2]) {
    test(`vector ${n}: the bytes, the signature, and what does not pass`, () => {
        const text = section(`Vector ${n}:`);
        const lease = JSON.parse(block(text, "json"));
        const published = block(text, "text");
        // The bytes a server makes from the answer are the bytes on the page.
        const bytes = signedBytes(lease);
        assert.equal(bytes, published);
        assert.ok(!published.endsWith("\n") && published.split("\n").length === 2, "two lines, no newline at the end");
        // The signature on the page is the one this key gives for them, and it checks.
        const signature = unb64(lease.signature);
        assert.equal(signature.length, 64);
        assert.equal(b64url(crypto.sign(null, Buffer.from(bytes, "utf8"), privateOf(seed))), lease.signature);
        assert.ok(crypto.verify(null, Buffer.from(bytes, "utf8"), publicOf(publicRaw), signature));
        assert.equal(unb64(lease.key_share).length, 32);

        // What other writers make of the same lease is another message, and does not check:
        // a space after each colon and comma (Python's defaults), every letter outside ASCII
        // escaped, the limits as the answer had them, the signature left in, no first line.
        const body = bytes.slice(bytes.indexOf("\n") + 1);
        const escaped = "\\" + "u";
        const not = {
            spaced: "quillo-lease-v1\n" + JSON.stringify(JSON.parse(body), null, 1).replaceAll(/\n\s*/g, " ").replaceAll("{ ", "{").replaceAll(" }", "}"),
            ascii: "quillo-lease-v1\n" + body.replaceAll(/[^\x00-\x7f]/g, (c) => escaped + c.charCodeAt(0).toString(16).padStart(4, "0")),
            limitsAsSent: "quillo-lease-v1\n" + JSON.stringify(Object.fromEntries(ORDER.map((k) => [k, lease[k]]))),
            withSignature: "quillo-lease-v1\n" + JSON.stringify({ ...JSON.parse(body), signature: lease.signature }),
            noFirstLine: body,
            crlf: "quillo-lease-v1\r\n" + body,
            newlineAtEnd: bytes + "\n",
        };
        for (const [name, other] of Object.entries(not)) {
            if (name === "ascii" && n === 1) {
                assert.equal(other, bytes, "vector 1 is all ASCII");
                continue;
            }
            assert.notEqual(other, bytes, name);
            assert.ok(!crypto.verify(null, Buffer.from(other, "utf8"), publicOf(publicRaw), signature), `${name} must not check`);
        }
        // One second later, signed by the same key: another signature.
        const later = signedBytes({ ...lease, issued: lease.issued + 1 });
        assert.ok(!crypto.verify(null, Buffer.from(later, "utf8"), publicOf(publicRaw), signature));
    });
}

test("the second vector holds what the first does not", () => {
    const one = JSON.parse(block(section("Vector 1:"), "json"));
    const two = JSON.parse(block(section("Vector 2:"), "json"));
    // Two limits left out of the first answer; three of the second; both signed with four.
    assert.deepEqual(Object.keys(one.limits), ["seats", "tier"]);
    assert.deepEqual(Object.keys(two.limits), ["tier"]);
    for (const v of [1, 2]) assert.match(block(section(`Vector ${v}:`), "text"), /"limits":\{"seats":[^,]+,"tier":"(?:[^"\\]|\\.)*","max_pages":null,"max_components":null\}/);
    // Letters outside ASCII, a quote, a slash, a tab, a backslash: all in the tier.
    for (const mark of ["É", "日", '"', "/", "\t", "\\"]) assert.ok(two.limits.tier.includes(mark), JSON.stringify(mark));
    // The answer's own order is not the signed one, and its unknown field is not signed.
    assert.equal(Object.keys(two)[0], "signature");
    assert.ok("note" in two && !block(section("Vector 2:"), "text").includes("note"));
});
