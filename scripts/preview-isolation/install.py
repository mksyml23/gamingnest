#!/usr/bin/env python3
"""Install the guest-only network boundary in Netlify Deploy Previews only."""
from __future__ import annotations

import os
import re
import shutil
import sys
from html.parser import HTMLParser
from pathlib import Path


class ActualTagLocator(HTMLParser):
    """Find real tags while correctly ignoring markup inside scripts/comments."""
    def __init__(self, source: str):
        super().__init__(convert_charrefs=False)
        self.source = source
        self.line_starts = [0] + [m.end() for m in re.finditer("\\n", source)]
        self.tags = []

    def _offset(self) -> int:
        line, column = self.getpos()
        return self.line_starts[line - 1] + column

    def handle_starttag(self, tag, attrs):
        start = self._offset()
        raw = self.get_starttag_text() or ""
        self.tags.append((tag.lower(), start, start + len(raw), dict(attrs)))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)


def actual_tags(source: str):
    parser = ActualTagLocator(source)
    parser.feed(source)
    parser.close()
    return parser.tags

ROOT = Path(__file__).resolve().parents[2]
PUBLISH = ROOT / "soepgames"
SOURCE = ROOT / "scripts" / "preview-isolation" / "preview-isolation.js"
MARKER = "<!-- GN_PREVIEW_ISOLATION -->"
HEADER_MARKER = "# GN_PREVIEW_ISOLATION_BEGIN"
HEADER_BLOCK = """# GN_PREVIEW_ISOLATION_BEGIN
/*
  Content-Security-Policy: default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' https://gamingnest-first-open-isolated-test.mksyml2-lukianets.workers.dev/health; frame-src 'self'; form-action 'self'; object-src 'none'; base-uri 'self'
# GN_PREVIEW_ISOLATION_END
"""


def install() -> int:
    context = os.environ.get("CONTEXT", "")
    if context != "deploy-preview":
        print(f"preview isolation: no-op (CONTEXT={context or 'unset'})")
        return 0

    if not SOURCE.is_file() or not PUBLISH.is_dir():
        raise RuntimeError("preview isolation inputs are missing; refusing to build an unguarded preview")

    target_js = PUBLISH / "preview-isolation.js"
    # Only preview #37 gets a narrow diagnostic. No auth, points requests or writes.
    # Keep nativeFetch private; all ordinary cross-origin fetches remain blocked.
    guard = SOURCE.read_text(encoding="utf-8")
    marker = '  const nativeFetch = window.fetch.bind(window);'
    if guard.count(marker) != 1:
        raise RuntimeError("preview network guard changed; refusing diagnostic install")
    probe = '''
  if (location.origin === "https://deploy-preview-37--soepgames.netlify.app") {
    Object.defineProperty(window, "__GN_TEST_WORKER_HEALTH__", { value: async () => {
      const r = await nativeFetch("https://gamingnest-first-open-isolated-test.mksyml2-lukianets.workers.dev/health", {
        method: "GET", mode: "cors", credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer"
      });
      if (!r.ok) throw new Error("test worker health unavailable");
      const data = await r.json();
      if (data.ok !== true || data.mode !== "isolated-first-open-test" || data.writesEnabled !== false || data.productionReadiness !== false) {
        throw new Error("test worker is not safely isolated");
      }
      return { connected: true, writesEnabled: false, productionReadiness: false };
    }, configurable: false, writable: false });
  }
'''
    guard = guard.replace(marker, marker + probe)
    target_js.write_text(guard, encoding="utf-8")

    html_files = sorted(path for path in PUBLISH.rglob("*.html") if path.name != "robots.html")
    if not html_files:
        raise RuntimeError("no published HTML files found; refusing to deploy an unguarded preview")

    touched = 0
    for path in html_files:
        text = path.read_text(encoding="utf-8")
        # The existing site ships a JSONBin write credential in its client HTML.
        # It is never needed in a guest preview: the runtime shim stores Just Click's
        # preview board locally. Redact the known key-bearing declarations before
        # publishing; refuse the build if the credential family remains present.
        if path.relative_to(PUBLISH).as_posix() == "games/index.html":
            text, count = re.subn(r"const k = \[.*?\];", 'const k = ["", "", "", "", "", ""];', text, count=1)
            if count != 1:
                raise RuntimeError("could not redact homepage JSONBin key material; refusing deploy preview")
        if path.relative_to(PUBLISH).as_posix() == "games/justclick.html":
            text, count = re.subn(r"""const accessKey = ['"][^'"]*['"]\s*;""", "const accessKey = '';", text, count=1)
            if count != 1:
                raise RuntimeError("could not redact Just Click JSONBin key; refusing deploy preview")
            text, count = re.subn(r"""(jsonBinKey\s*:\s*)['"][^'"]*['"]""", r"\1''", text, count=1)
            if count != 1:
                raise RuntimeError("could not redact Just Click save credential; refusing deploy preview")
        if "$2a$10$" in text:
            raise RuntimeError(f"JSONBin credential material remains in {path.relative_to(PUBLISH)}")
        tags = actual_tags(text)
        scripts = [entry for entry in tags if entry[0] == "script"]
        already_guarded = bool(scripts and scripts[0][3].get("src") == "/preview-isolation.js")
        if MARKER in text:
            if not already_guarded:
                raise RuntimeError(f"guard marker is not a real first script in {path.relative_to(PUBLISH)}")
            if text != path.read_text(encoding="utf-8"):
                path.write_text(text, encoding="utf-8")
            continue
        tag = f'{MARKER}<script src="/preview-isolation.js"></script>'
        heads = [entry for entry in tags if entry[0] == "head"]
        if heads:
            pos = heads[0][2]
        elif scripts:
            pos = scripts[0][1]
        else:
            bodies = [entry for entry in tags if entry[0] == "body"]
            if not bodies:
                raise RuntimeError(f"cannot safely inject preview guard into {path.relative_to(PUBLISH)}")
            pos = bodies[0][2]
        if scripts and scripts[0][1] < pos:
            pos = scripts[0][1]
        text = text[:pos] + "\n" + tag + "\n" + text[pos:]
        path.write_text(text, encoding="utf-8")
        touched += 1

    # Remove the obsolete, non-runtime backup that still contains a JSONBin key.
    # Other credential traces are fatal; do not publish them in a deploy preview.
    for path in PUBLISH.rglob("*"):
        if not path.is_file() or b"$2a$10$" not in path.read_bytes():
            continue
        rel = path.relative_to(PUBLISH).as_posix()
        if rel == "games/index.html.incaseofcorruption.bak":
            path.unlink()
            print("preview isolation: removed obsolete credential-bearing backup")
        else:
            raise RuntimeError(f"JSONBin credential material remains in published asset {rel}")

    headers = PUBLISH / "_headers"
    existing = headers.read_text(encoding="utf-8") if headers.exists() else ""
    if HEADER_MARKER in existing:
        existing = existing[:existing.index(HEADER_MARKER)].rstrip() + "\n"
    headers.write_text(existing.rstrip() + ("\n\n" if existing.strip() else "") + HEADER_BLOCK, encoding="utf-8")

    # Fail closed: parse real tags, not HTML-looking text inside script literals.
    for path in html_files:
        text = path.read_text(encoding="utf-8")
        scripts = [entry for entry in actual_tags(text) if entry[0] == "script"]
        if MARKER not in text or not scripts or scripts[0][3].get("src") != "/preview-isolation.js":
            raise RuntimeError(f"preview guard missing or late in {path.relative_to(PUBLISH)}")
    print(f"preview isolation installed: {touched} HTML files; CSP in {headers.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(install())
    except Exception as exc:
        print(f"preview isolation FAILED CLOSED: {exc}", file=sys.stderr)
        sys.exit(2)
