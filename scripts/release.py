#!/usr/bin/env python3
"""Stamp a release of this mod so Sine's auto-updater sees it.

Sine updates a GitHub-installed mod only when `updatedAt` in the repo's theme.json is newer than the installed
copy's; the `version` number is never compared. (If theme.json has no `updatedAt`, Sine falls back to the GitHub
repo's `updated_at`, which does NOT change on `git push`, so that fallback never offers an update.)

This script sets `updatedAt` to the current UTC time (full timestamp, so two releases in a day both count),
optionally bumps `version`, and records a fingerprint of the files Sine ships in .release.json so
tests/release.test.js can tell when code changed without a new stamp.

Usage:
  python3 scripts/release.py                 # restamp updatedAt only
  python3 scripts/release.py --bump patch    # also bump version (patch | minor | major)
  python3 scripts/release.py --version 1.2.3 # or set it explicitly
  python3 scripts/release.py --dry-run       # show what would change
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The line that is excluded from the fingerprint (it changes on every stamp). tests/release.test.js uses the
# same pattern, so keep the two in sync.
UPDATED_LINE = re.compile(rb'^[ \t]*"updatedAt"[ \t]*:[ \t]*"[^"]*"[ \t]*,?[ \t]*\r?\n', re.M)
VERSION = re.compile(r'("version"\s*:\s*")(\d+)\.(\d+)\.(\d+)(")')


def shipped_files(theme):
    """Files Sine installs for this mod: theme.json, preferences.json and everything theme.json references."""
    files = {"theme.json"}
    if os.path.isfile(os.path.join(ROOT, "preferences.json")):
        files.add("preferences.json")
    files.update((theme.get("scripts") or {}).keys())
    files.update((theme.get("style") or {}).values())
    return sorted(files)


def fingerprint(theme):
    h = hashlib.sha256()
    for rel in shipped_files(theme):
        with open(os.path.join(ROOT, rel), "rb") as f:
            data = f.read()
        if rel == "theme.json":
            data = UPDATED_LINE.sub(b"", data)
        h.update(rel.encode() + b"\n" + data + b"\n")
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--bump", choices=["patch", "minor", "major"])
    g.add_argument("--version")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    path = os.path.join(ROOT, "theme.json")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    theme = json.loads(text)

    version = theme["version"]
    if a.version:
        if not re.fullmatch(r"\d+\.\d+\.\d+", a.version):
            sys.exit("--version must look like 1.2.3")
        version = a.version
    elif a.bump:
        major, minor, patch = (int(x) for x in version.split("."))
        version = {"major": f"{major + 1}.0.0", "minor": f"{major}.{minor + 1}.0", "patch": f"{major}.{minor}.{patch + 1}"}[a.bump]

    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if version != theme["version"]:
        text, n = VERSION.subn(lambda m: m.group(1) + version + m.group(5), text, count=1)
        if n != 1:
            sys.exit('could not find a "version": "x.y.z" line in theme.json')

    stamp_line = re.compile(r'("updatedAt"\s*:\s*")[^"]*(")')
    if stamp_line.search(text):
        text = stamp_line.sub(lambda m: m.group(1) + now + m.group(2), text, count=1)
    else:
        m = re.search(r'^([ \t]*)"version"[^\n]*\n', text, re.M)
        if not m:
            sys.exit("no version line to anchor updatedAt after")
        text = text[: m.end()] + f'{m.group(1)}"updatedAt": "{now}",\n' + text[m.end():]

    new_theme = json.loads(text)  # make sure we still have valid JSON
    print(f"version   {theme['version']} -> {new_theme['version']}")
    print(f"updatedAt {theme.get('updatedAt', '(none)')} -> {new_theme['updatedAt']}")
    if a.dry_run:
        return 0

    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    with open(os.path.join(ROOT, ".release.json"), "w", encoding="utf-8") as f:
        json.dump({"updatedAt": now, "version": new_theme["version"], "files": fingerprint(new_theme)}, f, indent=2)
        f.write("\n")
    print("stamped theme.json and .release.json. Commit both, push, and merge to main.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
