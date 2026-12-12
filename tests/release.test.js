// Fails if the mod's shipped files changed without a fresh release stamp.   Run: node tests/release.test.js
//
// Why: Sine only updates a GitHub-installed mod when `updatedAt` in theme.json is newer than the installed copy's.
// (Its fallback, GitHub's repo `updated_at`, does not move on `git push`, so we always ship our own.)
// `python3 scripts/release.py` stamps updatedAt and records a fingerprint of the shipped files in .release.json;
// this test recomputes the fingerprint and fails if it no longer matches.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = path.join(__dirname, "..");
// Must match UPDATED_LINE in scripts/release.py.
const UPDATED_LINE = /^[ \t]*"updatedAt"[ \t]*:[ \t]*"[^"]*"[ \t]*,?[ \t]*\r?\n/gm;

let failed = 0;
function check(label, cond, hint) {
  console.log((cond ? "PASS" : "FAIL") + "  " + label);
  if (!cond) {
    failed++;
    if (hint) console.log("      -> " + hint);
  }
}

const themeText = fs.readFileSync(path.join(root, "theme.json"), "utf8");
const theme = JSON.parse(themeText);

const stamp = theme.updatedAt;
check(
  "theme.json has an updatedAt as a full UTC timestamp (YYYY-MM-DDTHH:MM:SSZ)",
  typeof stamp === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(stamp) && !Number.isNaN(Date.parse(stamp)),
  "run: python3 scripts/release.py --bump patch"
);
check(
  "updatedAt isn't in the future",
  typeof stamp === "string" && Date.parse(stamp) <= Date.now() + 5 * 60 * 1000,
  "a future stamp would make later releases look older; run: python3 scripts/release.py"
);

const recordFile = path.join(root, ".release.json");
const record = fs.existsSync(recordFile) ? JSON.parse(fs.readFileSync(recordFile, "utf8")) : null;
check(".release.json exists", !!record, "run: python3 scripts/release.py");

if (record) {
  check(".release.json matches theme.json's updatedAt and version", record.updatedAt === stamp && record.version === theme.version,
    "theme.json was edited by hand; run: python3 scripts/release.py");

  const files = new Set(["theme.json"]);
  if (fs.existsSync(path.join(root, "preferences.json"))) files.add("preferences.json");
  Object.keys(theme.scripts || {}).forEach((f) => files.add(f));
  Object.values(theme.style || {}).forEach((f) => files.add(f));

  const h = crypto.createHash("sha256");
  for (const rel of [...files].sort()) {
    let data = fs.readFileSync(path.join(root, rel));
    if (rel === "theme.json") data = Buffer.from(data.toString("latin1").replace(UPDATED_LINE, ""), "latin1");
    h.update(Buffer.concat([Buffer.from(rel + "\n"), data, Buffer.from("\n")]));
  }
  check(
    "shipped files (theme.json, preferences.json, scripts, styles) are unchanged since the last stamp",
    h.digest("hex") === record.files,
    "code changed without a new updatedAt, so Sine would never offer the update. Run: python3 scripts/release.py --bump patch"
  );
}

process.exit(failed ? 1 : 0);
