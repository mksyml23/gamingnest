#!/usr/bin/env python3
"""Add a scoped WhatsApp-channel CTA to the assembled homepage."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOME = ROOT / 'soepgames' / 'index.html'
OLD_CSS = '.dock-btn:hover { background: var(--p); color: #000; transform: translateY(-3px); box-shadow: 0 8px 20px rgba(0,191,255,0.4); }'
NEW_CSS = OLD_CSS + '''
        .dock-whatsapp {
            width: auto; min-width: 0; height: clamp(36px, 4vw, 42px); padding: 0 10px;
            gap: 7px; border: 1px solid rgba(37,211,102,0.45); border-radius: 999px;
            background: rgba(37,211,102,0.12); color: #d8ffe4;
            font-size: 0.7rem; font-weight: 700; white-space: nowrap;
        }
        .dock-whatsapp i { color: #25d366; }
        .dock-whatsapp:hover { background: #25d366; color: #07140b; box-shadow: 0 8px 20px rgba(37,211,102,0.35); }
        .dock-whatsapp:hover i { color: #07140b; }
        .dock-whatsapp:focus-visible { outline: 2px solid #25d366; outline-offset: 3px; }
        @media (max-width: 380px) {
            .dock-whatsapp { padding: 0 8px; gap: 5px; font-size: 0.66rem; }
        }'''
OLD_LINK = '''    <a href="https://whatsapp.com/channel/0029Vb7FDrcEwEk29ZSv7k44" class="dock-btn" target="_blank" rel="noopener noreferrer">
        <i class="fab fa-whatsapp"></i>
    </a>'''
NEW_LINK = '''    <a href="https://whatsapp.com/channel/0029Vb7FDrcEwEk29ZSv7k44" class="dock-btn dock-whatsapp" target="_blank" rel="noopener noreferrer" aria-label="Join GamingNest's WhatsApp channel" title="Join our WhatsApp channel">
        <span>Join our channel</span>
        <i class="fab fa-whatsapp" aria-hidden="true"></i>
    </a>'''

def replace_once(text, old, new):
    if text.count(old) != 1:
        raise RuntimeError(f'Expected exactly one homepage anchor; found {text.count(old)}')
    return text.replace(old, new, 1)

def transform(text):
    if 'dock-whatsapp' in text or 'Join our channel' in text:
        if text.count(NEW_CSS) == 1 and text.count(NEW_LINK) == 1:
            return text
        raise RuntimeError('Homepage contains a partial or conflicting WhatsApp CTA')
    return replace_once(replace_once(text, OLD_CSS, NEW_CSS), OLD_LINK, NEW_LINK)

def main():
    text = HOME.read_text(encoding='utf-8')
    updated = transform(text)
    if updated != text:
        HOME.write_text(updated, encoding='utf-8')
    print('WhatsApp channel invitation verified on assembled homepage')

if __name__ == '__main__':
    main()
