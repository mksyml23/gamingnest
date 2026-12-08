#!/usr/bin/env python3
"""Fail-closed, read-only browser smoke for the production ACES game bundle.

Run from the repository root with Chromium and Playwright installed:
  python3 tests/aces_browser_ci.py

Only Firebase/account plumbing is replaced with synthetic guest auth. The real
production ACES browser entry, save bridge, styles, and game bundle are served
read-only from soepgames/. Every browser request outside loopback is aborted;
Chromium also has an invalid proxy and external DNS resolution disabled.
"""
from __future__ import annotations

import os
import shutil
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = (ROOT / "soepgames").resolve()
BROWSER_ENTRY = SITE / "games/aces-assets/assets/browser.mjs"
GAME_BUNDLE = SITE / "games/aces-assets/assets/game-bundle.mjs"
MAX_ASSET_BYTES = 8 * 1024 * 1024

# Synthetic auth and an inert game-points hook only. The actual ACES game code
# and its local guest-save bridge are not replaced.
SYNTHETIC_MODULE = b'''export const auth={currentUser:null};
export const firestore=Object.freeze({synthetic:true});
export const markGameStarted=()=>{};
export const onAuthStateChanged=(_auth,callback)=>{queueMicrotask(()=>callback(null));return()=>{}};
export const doc=()=>({});
export const increment=value=>value;
export const runTransaction=async(_db,callback)=>callback({get:async()=>({exists:()=>false,data:()=>null}),set:()=>{}});
'''
IMPORT_REWRITES = (
    ("import {markGameStarted as markAcesGameStarted} from '/games/game-points.js';",
     "import {markGameStarted as markAcesGameStarted} from './__synthetic__.mjs';"),
    ("import {auth, firestore} from '/firebase-app.js';",
     "import {auth, firestore} from './__synthetic__.mjs';"),
    ("import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';",
     "import {onAuthStateChanged} from './__synthetic__.mjs';"),
    ("import {doc, runTransaction} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';",
     "import {doc, runTransaction} from './__synthetic__.mjs';"),
)

CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "connect-src 'self'; font-src 'self' data:; media-src 'self' blob:; "
    "worker-src 'self' blob:; frame-src 'none'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)


class PreviewHandler(BaseHTTPRequestHandler):
    server_version = "ACES-Isolated-Test"
    sys_version = ""

    def log_message(self, *_args) -> None:
        # Never emit request paths, query strings, user data, or browser output.
        return

    def end_headers(self) -> None:
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Isolated-Preview", "true")
        self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self) -> None:
        parsed = urlsplit(self.path)
        relative = unquote(parsed.path).lstrip("/")
        if relative == "games/game-points.js":
            self._send(200, "text/javascript; charset=utf-8", SYNTHETIC_MODULE)
            return
        if relative == "games/aces-assets/assets/__synthetic__.mjs":
            self._send(200, "text/javascript; charset=utf-8", SYNTHETIC_MODULE)
            return
        try:
            candidate = (SITE / relative).resolve(strict=True)
            candidate.relative_to(SITE)
        except (OSError, ValueError):
            self._send(404, "text/plain; charset=utf-8", b"not found")
            return
        if not candidate.is_file() or candidate.stat().st_size > MAX_ASSET_BYTES:
            self._send(404, "text/plain; charset=utf-8", b"not found")
            return
        if candidate == BROWSER_ENTRY:
            source = candidate.read_text(encoding="utf-8")
            for old, new in IMPORT_REWRITES:
                if source.count(old) != 1:
                    self._send(500, "text/plain; charset=utf-8", b"unexpected ACES bootstrap imports")
                    return
                source = source.replace(old, new)
            self._send(200, "text/javascript; charset=utf-8", source.encode("utf-8"))
            return
        if candidate.suffix in (".mjs", ".js"):
            content_type = "text/javascript; charset=utf-8"
        elif candidate.suffix == ".css":
            content_type = "text/css; charset=utf-8"
        elif candidate.suffix in (".html", ".htm"):
            content_type = "text/html; charset=utf-8"
        elif candidate.suffix == ".svg":
            content_type = "image/svg+xml"
        elif candidate.suffix in (".png", ".webp", ".jpg", ".jpeg", ".ico"):
            content_type = "image/" + ("jpeg" if candidate.suffix in (".jpg", ".jpeg") else candidate.suffix[1:])
        else:
            content_type = "application/octet-stream"
        self._send(200, content_type, candidate.read_bytes())
        if candidate == GAME_BUNDLE:
            self.server.game_bundle_served = True

    def do_POST(self) -> None:
        self._send(405, "text/plain; charset=utf-8", b"read-only")

    do_PUT = do_POST
    do_PATCH = do_POST
    do_DELETE = do_POST

    def _send(self, status: int, content_type: str, body: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class SmokeFailure(RuntimeError):
    """A fixed, reviewed assertion message safe to include in CI output."""


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise SmokeFailure(message)


def run() -> None:
    _require(SITE.is_dir(), "ACES site files are missing")
    _require(BROWSER_ENTRY.is_file(), "ACES browser entry is missing")
    _require(GAME_BUNDLE.is_file() and GAME_BUNDLE.stat().st_size > 200_000,
             "production ACES game bundle is missing or unexpectedly small")

    server = ThreadingHTTPServer(("127.0.0.1", 0), PreviewHandler)
    server.daemon_threads = True
    server.game_bundle_served = False
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    external_attempts = 0
    browser = None
    page = None
    page_errors = 0
    asset_failures = 0
    stage = "starting Playwright"
    try:
        with sync_playwright() as playwright:
            stage = "launching isolated Chromium"
            executable = os.environ.get("ACES_CHROMIUM_EXECUTABLE") or shutil.which("chromium")
            launch_options = {
                "headless": True,
                "args": [
                    "--no-sandbox",
                    "--disable-background-networking",
                    "--disable-component-update",
                    "--disable-default-apps",
                    "--no-first-run",
                    "--no-default-browser-check",
                    "--disable-features=NetworkPrediction,PreconnectToSearch,MediaRouter",
                    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
                    "--proxy-server=http://127.0.0.1:9",
                    "--proxy-bypass-list=localhost;127.0.0.1",
                    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
                ],
            }
            if executable:
                launch_options["executable_path"] = executable
            browser = playwright.chromium.launch(**launch_options)
            stage = "configuring isolated browser context"
            context = browser.new_context(service_workers="block", accept_downloads=False)

            def block_external(route) -> None:
                nonlocal external_attempts
                parsed = urlsplit(route.request.url)
                if parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost") and parsed.port == server.server_port:
                    route.continue_()
                else:
                    external_attempts += 1
                    route.abort("blockedbyclient")

            context.route("**/*", block_external)
            # Requests from game code to WebSockets are denied too; CSP is an
            # additional layer, not the only enforcement point.
            def block_websocket(websocket) -> None:
                nonlocal external_attempts
                external_attempts += 1
                websocket.close(code=1008, reason="external network disabled")

            context.route_web_socket("**/*", block_websocket)
            page = context.new_page()
            def note_page_error(_error) -> None:
                nonlocal page_errors
                page_errors += 1

            def note_response(response) -> None:
                nonlocal asset_failures
                if response.status >= 400:
                    asset_failures += 1

            page.on('pageerror', note_page_error)
            page.on('response', note_response)
            page.add_init_script("""
                (() => {
                  window.__acesCanvasOps = 0;
                  window.__acesKeyEvents = 0;
                  document.addEventListener('keydown', () => window.__acesKeyEvents++, true);
                  const proto = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
                  if (proto) for (const name of ['fillRect','strokeRect','drawImage','clearRect']) {
                    const original = proto[name];
                    if (typeof original === 'function') proto[name] = function(...args) {
                      window.__acesCanvasOps++;
                      return original.apply(this, args);
                    };
                  }
                })();
            """)
            stage = "loading the ACES page"
            page.goto(f"http://127.0.0.1:{server.server_port}/games/aces.html", wait_until="domcontentloaded", timeout=30_000)
            stage = "waiting for synthetic guest-save status"
            page.locator("#aces-save-status").wait_for(state="visible", timeout=30_000)
            stage = "checking synthetic guest-save status"
            page.wait_for_function(
                "document.querySelector('#aces-save-status')?.textContent === 'Guest: saved on this device'",
                timeout=30_000,
            )
            _require(page.locator("#aces-save-panel").evaluate("e => getComputedStyle(e).display === 'none'"),
                     "synthetic guest save did not launch")
            stage = "waiting for the ACES hub"
            try:
                page.locator("#hub-instant-start-btn").wait_for(state="visible", timeout=30_000)
            except Exception:
                # Fixed boolean/count diagnostics only: never print page text, URLs or user data.
                diag = page.evaluate("""() => {
                  const root = document.querySelector('#root');
                  const panel = document.querySelector('#aces-save-panel');
                  const text = document.body?.innerText || '';
                  return {
                    rootChildren: root?.childElementCount || 0,
                    canvasCount: document.querySelectorAll('canvas').length,
                    hubButtonCount: document.querySelectorAll('#hub-instant-start-btn').length,
                    startupFailed: text.includes('The game failed to start.'),
                    languageScreen: text.includes('SELECT LANGUAGE / TAAL'),
                    savePanelVisible: !!panel && getComputedStyle(panel).display !== 'none'
                  };
                }""")
                print(f"Safe diagnostics: {diag}; bundle_served={server.game_bundle_served}; page_errors={page_errors}; http_failures={asset_failures}; blocked_external={external_attempts}", file=sys.stderr)
                raise
            _require(page.locator("#hub-instant-start-btn").count() == 1,
                     "real ACES hub did not render its evaluation control")
            stage = "starting the evaluation game"
            page.locator("#hub-instant-start-btn").click(timeout=10_000)
            stage = "waiting for gameplay canvas"
            page.locator("canvas").first.wait_for(state="visible", timeout=30_000)
            page.wait_for_timeout(800)
            stage = "checking gameplay canvas rendering"
            _require(page.locator("canvas").first.evaluate("c => c.width > 0 && c.height > 0 && c.getBoundingClientRect().width > 0"),
                     "real ACES gameplay canvas did not render")
            stage = "sending gameplay keyboard input"
            page.keyboard.press("ArrowRight")
            page.keyboard.press("Space")
            page.wait_for_timeout(250)
            stage = "checking gameplay input and save isolation"
            gameplay = page.evaluate("({ops:window.__acesCanvasOps,keys:window.__acesKeyEvents,save:document.querySelector('#aces-save-status')?.textContent})")
            _require(gameplay["ops"] > 0, "real ACES canvas did not draw gameplay frames")
            _require(gameplay["keys"] >= 2, "keyboard gameplay input was not delivered")
            _require(gameplay["save"] == "Guest: saved on this device", "guest save isolation status changed")
            _require(server.game_bundle_served, "production ACES game bundle was not served")
            _require(external_attempts == 0, "external network request was blocked; test must remain offline")
            context.close()
            browser.close()
            browser = None
    except SmokeFailure as error:
        # These assertion messages are fixed strings defined in this test.
        raise RuntimeError(str(error)) from None
    except Exception as error:
        # Keep CI logs safe: report only a fixed stage and exception type.
        raise RuntimeError(
            f"ACES isolated browser test failed during {stage} ({type(error).__name__}); details suppressed"
        ) from None
    finally:
        if browser is not None:
            try:
                browser.close()
            except Exception:
                pass
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)

    print("ACES browser smoke passed: production game bundle loaded, evaluation started, canvas rendered, guest-only save mode, no external requests.")


if __name__ == "__main__":
    try:
        run()
    except RuntimeError as error:
        # Messages are fixed strings only; never print exception details/URLs.
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
