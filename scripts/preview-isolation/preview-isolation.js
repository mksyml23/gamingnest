/* Deploy-Preview-only guest isolation. This file is installed only when CONTEXT=deploy-preview. */
(() => {
  "use strict";
  if (window.__GN_PREVIEW_ISOLATION__) return;

  const STORAGE_PREFIX = "gn-preview-isolation:jsonbin:";
  const memoryBins = new Map();
  const blocked = [];
  const resolved = raw => {
    try { return new URL(raw, location.href); } catch (_) { return null; }
  };
  const rememberBlock = (kind, url) => {
    blocked.push({ kind, url: String(url).slice(0, 500) });
    try { console.warn("[guest preview] blocked external request:", kind, url); } catch (_) {}
  };
  const jsonBin = url => url && /(^|\.)jsonbin\.io$/i.test(url.hostname);
  const readBin = key => {
    try {
      const value = localStorage.getItem(STORAGE_PREFIX + key);
      return value === null ? {} : JSON.parse(value);
    } catch (_) { return memoryBins.get(key) || {}; }
  };
  const writeBin = (key, value) => {
    memoryBins.set(key, value);
    try { localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value)); } catch (_) {}
  };
  const response = payload => new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json", "X-GN-Preview-Local": "1" }
  });
  const jsonBinFetch = async (url, init) => {
    const parts = url.pathname.split("/").filter(Boolean);
    const bin = parts[parts.indexOf("b") + 1] || "unknown";
    const key = encodeURIComponent(bin);
    const method = String(init && init.method || "GET").toUpperCase();
    let record = readBin(key);
    if (method === "PUT" || method === "POST") {
      let body = init && init.body;
      if (typeof body === "string") {
        try { record = JSON.parse(body); } catch (_) { record = {}; }
      } else if (body && typeof body === "object") {
        record = body;
      }
      writeBin(key, record);
      return response({ record, metadata: { id: bin, privatePreview: true } });
    }
    return response({ record, metadata: { id: bin, privatePreview: true } });
  };

  const nativeFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {
    const raw = input && typeof input === "object" && "url" in input ? input.url : input;
    const url = resolved(raw);
    if (!url) return Promise.reject(new TypeError("Guest preview blocked an invalid URL"));
    if (jsonBin(url)) {
      rememberBlock("jsonbin-local-only", url.href);
      return jsonBinFetch(url, init || {});
    }
    if ((url.protocol === "https:" || url.protocol === "http:") && url.origin !== location.origin) {
      rememberBlock("cross-origin-fetch", url.href);
      return Promise.reject(new TypeError("External network access is disabled in this guest preview"));
    }
    return nativeFetch(input, init);
  };

  if (window.XMLHttpRequest) {
    const xhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, rawUrl, ...rest) {
      const url = resolved(rawUrl);
      if (!url || ((url.protocol === "https:" || url.protocol === "http:") && url.origin !== location.origin)) {
        rememberBlock("cross-origin-xhr", rawUrl);
        throw new DOMException("External network access is disabled in this guest preview", "NetworkError");
      }
      return xhrOpen.call(this, method, rawUrl, ...rest);
    };
  }
  if (navigator.sendBeacon && window.Navigator && Navigator.prototype.sendBeacon) {
    const originalBeacon = Navigator.prototype.sendBeacon;
    try {
      Object.defineProperty(Navigator.prototype, "sendBeacon", { configurable: true, writable: true, value(url, data) {
        const parsed = resolved(url);
        if (!parsed || parsed.origin !== location.origin) {
          rememberBlock("cross-origin-beacon", url);
          return false;
        }
        return originalBeacon.call(this, parsed.href, data);
      }});
    } catch (_) {}
  }
  if (window.WebSocket) {
    window.WebSocket = function(url) {
      rememberBlock("websocket", url);
      throw new DOMException("WebSockets are disabled in this guest preview", "NetworkError");
    };
    window.WebSocket.prototype = WebSocket.prototype;
  }
  if (window.EventSource) {
    window.EventSource = function(url) {
      rememberBlock("eventsource", url);
      throw new DOMException("Event streams are disabled in this guest preview", "NetworkError");
    };
  }
  const originalOpen = window.open.bind(window);
  window.open = function(url, ...args) {
    if (url && resolved(url)?.origin !== location.origin) {
      rememberBlock("external-window", url);
      return null;
    }
    return originalOpen(url, ...args);
  };

  window.__GN_PREVIEW_ISOLATION__ = Object.freeze({
    mode: "guest-only",
    blocked,
    storagePrefix: STORAGE_PREFIX
  });

  const disableAccountControls = root => {
    if (!root || !root.querySelectorAll) return;
    const selector = "#google-login, #account-submit, #account-reset, #account-switch-button, #account-email, #account-password, input[type='password']";
    const controls = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
    for (const el of controls) {
      if (el instanceof HTMLInputElement) {
        el.disabled = true;
        el.autocomplete = "off";
        el.value = "";
        el.placeholder = "Disabled in guest preview";
      } else {
        el.disabled = true;
        el.setAttribute("aria-disabled", "true");
        el.title = "Sign-in is disabled in this guest preview";
      }
    }
  };
  const showGuestNotice = () => {
    if (!document.body || document.getElementById("gn-preview-isolation-banner")) return;
    const banner = document.createElement("div");
    banner.id = "gn-preview-isolation-banner";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    banner.textContent = "Guest preview: account sign-in, cloud saves and online services are disabled. Just Click’s leaderboard is local to this browser only. Do not enter account credentials.";
    banner.style.cssText = "position:sticky;top:0;z-index:2147483647;box-sizing:border-box;width:100%;padding:8px 12px;background:#172554;color:#fff;font:600 13px/1.4 system-ui,sans-serif;text-align:center;border-bottom:2px solid #38bdf8;";
    document.body.insertBefore(banner, document.body.firstChild);
    disableAccountControls(document);
    if (window.MutationObserver) {
      const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) disableAccountControls(node);
        }
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showGuestNotice, { once: true });
  else showGuestNotice();
})();
