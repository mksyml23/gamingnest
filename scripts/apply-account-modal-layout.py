#!/usr/bin/env python3
"""Add viewport-aware account dialog layout and keyboard focus handling."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "soepgames"
HOME = ROOT / "index.html"
STYLE_MARKER = "<!-- GamingNest account modal viewport layout -->"
SCRIPT_MARKER = "<!-- GamingNest account modal keyboard support -->"
STYLE = r"""<!-- GamingNest account modal viewport layout -->
<style>
#modal-account {
    box-sizing: border-box;
    inset: auto;
    top: var(--gn-account-viewport-top, 0px);
    left: var(--gn-account-viewport-left, 0px);
    width: var(--gn-account-viewport-width, 100vw);
    height: var(--gn-account-viewport-height, 100vh);
    padding: max(12px, env(safe-area-inset-top, 0px))
             max(12px, env(safe-area-inset-right, 0px))
             max(12px, env(safe-area-inset-bottom, 0px))
             max(12px, env(safe-area-inset-left, 0px));
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
}
#modal-account .account-box {
    box-sizing: border-box;
    width: min(400px, 100%);
    max-width: 100%;
    max-height: calc(var(--gn-account-viewport-height, 100vh) - 24px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-padding-block: 16px;
}
#modal-account :is(input, textarea, select, button, a, [tabindex]) {
    scroll-margin-block: 16px;
}
#modal-account :focus-visible {
    outline: 3px solid #00bfff;
    outline-offset: 3px;
}
#modal-account .close-modal {
    z-index: 1;
    cursor: pointer;
}
@media (max-width: 480px) {
    #modal-account .account-box { padding: clamp(18px, 5vw, 30px); }
}
</style>"""
SCRIPT = r"""<!-- GamingNest account modal keyboard support -->
<script>
(() => {
    const install = () => {
        const dialog = document.getElementById('modal-account');
        if (!dialog || dialog.dataset.gnAccountModalKeyboardReady === 'true' ||
            typeof window.openAccount !== 'function' || typeof window.closeModal !== 'function') return;
        dialog.dataset.gnAccountModalKeyboardReady = 'true';

    const closeControl = dialog.querySelector('.close-modal');
    if (closeControl) {
        closeControl.setAttribute('role', 'button');
        closeControl.setAttribute('tabindex', '0');
        closeControl.setAttribute('aria-label', 'Close account');
        closeControl.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                window.closeModal('modal-account');
            }
        });
    }

    let opener = null;
    const originalOpen = window.openAccount;
    const originalClose = window.closeModal;
    const isOpen = () => getComputedStyle(dialog).display !== 'none';
    const focusables = () => [...dialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].filter((element) => element.getClientRects().length > 0);
    const focusInitial = () => {
        const target = dialog.querySelector('#account-email') || focusables()[0] || dialog;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest' });
    };

    if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1');
    window.openAccount = function (...args) {
        opener = document.activeElement;
        const result = originalOpen.apply(this, args);
        requestAnimationFrame(focusInitial);
        syncVisualViewport();
        return result;
    };
    window.closeModal = function (id, ...args) {
        const wasOpen = id === 'modal-account' && isOpen();
        const result = originalClose.call(this, id, ...args);
        if (wasOpen && opener && opener.isConnected) opener.focus({ preventScroll: true });
        return result;
    };

    document.addEventListener('keydown', (event) => {
        if (!isOpen()) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            window.closeModal('modal-account');
            return;
        }
        if (event.key !== 'Tab') return;
        const items = focusables();
        if (!items.length) {
            event.preventDefault();
            dialog.focus();
            return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
            event.preventDefault();
            first.focus();
        }
    });
    document.addEventListener('focusin', (event) => {
        if (isOpen() && !dialog.contains(event.target)) focusInitial();
    });

    function syncVisualViewport() {
        const viewport = window.visualViewport;
        if (!viewport) return;
        dialog.style.setProperty('--gn-account-viewport-width', `${viewport.width}px`);
        dialog.style.setProperty('--gn-account-viewport-height', `${viewport.height}px`);
        dialog.style.setProperty('--gn-account-viewport-left', `${viewport.offsetLeft}px`);
        dialog.style.setProperty('--gn-account-viewport-top', `${viewport.offsetTop}px`);
    }
    syncVisualViewport();
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncVisualViewport, { passive: true });
        window.visualViewport.addEventListener('scroll', syncVisualViewport, { passive: true });
    }
    window.addEventListener('resize', syncVisualViewport, { passive: true });
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', install, { once: true });
    } else {
        install();
    }
})();
</script>"""

text = HOME.read_text(encoding="utf-8")
if text.count('id="modal-account"') != 1:
    raise RuntimeError("Expected exactly one account dialog; refusing layout patch")
if text.count("function openAccount()") != 1 or text.count("function closeModal(id)") != 1:
    raise RuntimeError("Expected account open/close handlers; refusing keyboard patch")
for marker, closing, content in ((STYLE_MARKER, "</head>", STYLE), (SCRIPT_MARKER, "</body>", SCRIPT)):
    if marker in text:
        if text.count(marker) != 1:
            raise RuntimeError(f"Duplicate account modal marker: {marker}")
        continue
    if text.count(closing) != 1:
        raise RuntimeError(f"Expected one {closing}; refusing account modal patch")
    text = text.replace(closing, content + "\n" + closing, 1)
HOME.write_text(text, encoding="utf-8")
print("Added viewport-aware, scroll-safe and keyboard-accessible account dialog")
