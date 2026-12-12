// Signs the vendor catalog official Quillo builds read for paid packages (Quillo's
// FEEDBACK121.md, Q-1950).
//
// vendors/index.json already carries the vault's own signature inside it. From the Quillo
// release after 0.8.30 the file as a whole also needs the two signatures the plugin catalog
// and the releases have, by the same two offline keys, and both must hold:
// vendors/index.json.sig, Ed25519, and vendors/index.json.mldsa.sig, ML-DSA-65 (FIPS 204).
// Run this after any change to vendors/index.json (after the vault's signature is written
// into it), then commit the three files. The bytes signed are the file's as it is.
//
//   node tools/sign-vendors.mjs
//
// KEY names the private Ed25519 key (default ~/.config/quillo/catalog-signing.pem) and
// KEY_MLDSA65 the ML-DSA-65 one (default ~/.config/quillo/signing-mldsa65.pem), both PKCS#8
// PEM, never in a repository. ML-DSA needs Node 24.7 or later.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fail = (text) => {
    console.error(`sign-vendors: ${text}`);
    process.exit(1);
};
// The keys Quillo has built in (its src/signed.rs and src/keys/): a key that signs to another
// is the wrong one.
const BUILT_IN = "gzuIv_3Ps2XytMlCikqoed1Glx270fYjXQEAFB4GcgM";
const BUILT_IN_MLDSA65 = "98db4e72f7a94ae1684d1e65e2173a397f6d37d865f20fa5204ede724fa0fb9d";

const keyFile = process.env.KEY || path.join(os.homedir(), ".config/quillo/catalog-signing.pem");
const key = crypto.createPrivateKey(fs.readFileSync(keyFile));
const pub = crypto.createPublicKey(key);
const raw = pub.export({ type: "spki", format: "der" }).subarray(-32).toString("base64url");
if (raw !== BUILT_IN) fail(`${keyFile} is not the key Quillo checks with (its public half is ${raw}, Quillo's ${BUILT_IN})`);

const mlFile = process.env.KEY_MLDSA65 || path.join(os.homedir(), ".config/quillo/signing-mldsa65.pem");
let mlKey;
try {
    mlKey = crypto.createPrivateKey(fs.readFileSync(mlFile));
} catch (e) {
    fail(`${mlFile} is not a private key this Node reads (${e.code || e.message}); ML-DSA needs Node 24.7 or later`);
}
const mlPub = crypto.createPublicKey(mlKey);
const mlRaw = mlKey.asymmetricKeyType === "ml-dsa-65" ? crypto.createHash("sha256").update(mlPub.export({ type: "spki", format: "der" }).subarray(-1952)).digest("hex") : mlKey.asymmetricKeyType;
if (mlRaw !== BUILT_IN_MLDSA65) fail(`${mlFile} is not the ML-DSA-65 key Quillo checks with (it is ${mlRaw}, Quillo's public half has the SHA-256 ${BUILT_IN_MLDSA65})`);

const file = path.join(here, "vendors/index.json");
const bytes = fs.readFileSync(file);
let catalog;
try {
    catalog = JSON.parse(bytes);
} catch (e) {
    fail(`vendors/index.json is not JSON (${e.message})`);
}
if (catalog.format !== 1 || !Array.isArray(catalog.vendors) || typeof catalog.signature !== "string" || !catalog.signature) {
    fail("vendors/index.json is not a vendor catalog with the vault's signature in it (format 1, vendors, signature)");
}
const sig = crypto.sign(null, bytes, key);
if (!crypto.verify(null, bytes, pub, sig)) fail("the signature made does not check");
const mlSig = crypto.sign(null, bytes, mlKey);
if (!crypto.verify(null, bytes, mlPub, mlSig)) fail("the ML-DSA-65 signature made does not check");
fs.writeFileSync(`${file}.sig`, sig.toString("base64url") + "\n");
fs.writeFileSync(`${file}.mldsa.sig`, mlSig.toString("base64url") + "\n");
console.log(`sign-vendors: vendors/index.json (${catalog.vendors.length} vendors, ${bytes.length} bytes): vendors/index.json.sig and vendors/index.json.mldsa.sig written`);
