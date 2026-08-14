#!/usr/bin/env python3
"""
Regenerate the plugin's data from the master library in one step.

Reads window.DATA from library.html, slims each club to the fields the plugin
needs (s, c, lg, sf, ss, sh, bs) and writes:
  1. clubs-api.json            — served by Vercel, fetched live by the plugin
  2. figma-plugin/ui.html      — the bundled fallback array (const CLUBS_BUNDLED = [...])

Usage:  python3 scripts/sync-plugin-data.py
"""
import re, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB  = os.path.join(ROOT, "library.html")
API  = os.path.join(ROOT, "clubs-api.json")
UI   = os.path.join(ROOT, "figma-plugin", "ui.html")

def main():
    html = open(LIB, encoding="utf-8").read()
    m = re.search(r"window\.DATA\s*=\s*(\[.*?\]);", html, re.S)
    if not m:
        sys.exit("ERROR: could not find window.DATA in library.html")
    data = json.loads(m.group(1))
    slim = [{"s": c["s"], "c": c["c"], "lg": c["lg"],
             "sf": c["sf"], "ss": c["ss"], "sh": c["sh"], "bs": c["bs"]} for c in data]
    payload = json.dumps(slim, ensure_ascii=False, separators=(",", ":"))

    # 1) hosted API json
    open(API, "w", encoding="utf-8").write(payload)

    # 2) bundled array inside the plugin UI
    ui = open(UI, encoding="utf-8").read()
    new_ui, n = re.subn(r"const CLUBS_BUNDLED = \[.*?\];",
                        lambda _: "const CLUBS_BUNDLED = " + payload + ";",
                        ui, count=1, flags=re.S)
    if n != 1:
        sys.exit("ERROR: could not find 'const CLUBS_BUNDLED = [...]' in figma-plugin/ui.html")
    open(UI, "w", encoding="utf-8").write(new_ui)

    print(f"Synced {len(slim)} clubs -> clubs-api.json and figma-plugin/ui.html")

if __name__ == "__main__":
    main()
