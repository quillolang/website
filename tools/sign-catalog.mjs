// Signs the plugin catalog `quillo install` reads (FEEDBACK104.md, Q-1567).
//
// Quillo checks plugins/index.json against plugins/index.json.sig with the public key built
// into it (src/install.rs CATALOG_KEY), and refuses a catalog that does not match: run this
// after any change to a plugin, its example or plugins/catalog.json, then commit both files.
// The site serves them as written; at start it says when they no longer match what the
// catalog would be.
//
// It starts the site with quillo, takes what /plugins/index.unsigned.json answers (the
// catalog as plugins.qwe makes it, byte for byte), writes it as plugins/index.json and signs
// it with the private key, which is never in a repository.
//
//   node tools/sign-catalog.mjs
//
// QUILLO names the binary (default ../quillo-app1/target/release/quillo); KEY the private
// key (default ~/.config/quillo/catalog-signing.pem, Ed25519, PKCS#8 PEM).
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const quillo = process.env.QUILLO || path.resolve(here, "../quillo-app1/target/release/quillo");
const keyFile = process.env.KEY || path.join(os.homedir(), ".config/quillo/catalog-signing.pem");
// The key Quillo has built in: a key that signs to another is the wrong one.
const BUILT_IN = "gzuIv_3Ps2XytMlCikqoed1Glx270fYjXQEAFB4GcgM";

const key = crypto.createPrivateKey(fs.readFileSync(keyFile));
const pub = crypto.createPublicKey(key);
const raw = pub.export({ type: "spki", format: "der" }).subarray(-32).toString("base64url");
if (raw !== BUILT_IN) {
    console.error(`sign-catalog: ${keyFile} is not the key Quillo checks the catalog with (its public half is ${raw}, Quillo's ${BUILT_IN})`);
    process.exit(1);
}

// The site reads content/ through links: each link's folder is allowed, as export.sh allows them.
const allow = [];
for (const name of fs.readdirSync(path.join(here, "content"))) {
    const p = path.join(here, "content", name);
    if (fs.lstatSync(p).isSymbolicLink()) {
        const real = fs.realpathSync(p);
        allow.push("--allow-path", fs.statSync(real).isDirectory() ? real : path.dirname(real));
    }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sign-catalog-"));
const port = 8700 + Math.floor(Math.random() * 90);
const site = spawn(quillo, ["run", path.join(here, "main.qwe"), ...allow, "--port", String(port), "--log", "off"], {
    cwd: here,
    env: { ...process.env, SITE_DB: path.join(tmp, "site.db"), MAIL_PROVIDER: "log" },
    stdio: ["ignore", "ignore", "pipe"],
});
let said = "";
site.stderr.on("data", (d) => (said += d));
const stop = () => {
    site.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
};

try {
    let bytes = null;
    const until = Date.now() + 120_000;
    while (!bytes) {
        if (site.exitCode !== null) throw new Error(`the site stopped:\n${said}`);
        if (Date.now() > until) throw new Error(`the site did not answer in 2 minutes:\n${said}`);
        try {
            const r = await fetch(`http://127.0.0.1:${port}/plugins/index.unsigned.json`);
            if (r.status !== 200) throw new Error(`/plugins/index.unsigned.json answered ${r.status}`);
            bytes = Buffer.from(await r.arrayBuffer());
        } catch (e) {
            if (String(e.message).includes("answered")) throw e;
            await new Promise((ok) => setTimeout(ok, 300));
        }
    }
    const n = JSON.parse(bytes).plugins.length;
    const sig = crypto.sign(null, bytes, key);
    if (!crypto.verify(null, bytes, pub, sig)) throw new Error("the signature made does not check");
    fs.writeFileSync(path.join(here, "plugins/index.json"), bytes);
    fs.writeFileSync(path.join(here, "plugins/index.json.sig"), sig.toString("base64url") + "\n");
    console.log(`sign-catalog: plugins/index.json (${n} plugins, ${bytes.length} bytes) and plugins/index.json.sig written`);
} catch (e) {
    console.error(`sign-catalog: ${e.message}`);
    process.exitCode = 1;
} finally {
    stop();
}
