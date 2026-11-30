from pathlib import Path
import base64
import json
import zlib

ROOT = Path(__file__).resolve().parents[1]
# Compressed JSON data for exact, unique-anchor patches; no executable payload.
PATCH_BLOB = (
    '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'
    '5p+L/wcjsVfN'
)
PATCHES = json.loads(zlib.decompress(base64.b64decode(PATCH_BLOB)))
# The quest-ledger patch changes the save-reset block below this helper, so a
# whole-block marker is unstable between builds. Keep an independent marker.
for item in PATCHES:
    if item['file'] == 'soepgames/games/idlegamedev.html' and item['label'].endswith(':30781'):
        stable_marker = '  // GN_EXCEL_IDLE_CONTROLS_V1'
        needle = '  const startNewStudio = (name) => {'
        if stable_marker not in item['new']:
            if item['new'].count(needle) != 1:
                raise RuntimeError('Expected one Idle Game Dev new-studio insertion')
            item['new'] = item['new'].replace(needle, stable_marker + '\n' + needle, 1)
        item['marker'] = stable_marker

def apply_patch(path, old, new, marker, label):
    text = path.read_bytes().decode('utf-8').replace('\r\n', '\n')
    present = text.count(marker)
    if present == 1:
        return text
    if present != 0:
        raise RuntimeError(f'Expected one idempotency marker for {label}; found {present}')
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f'Expected exactly one anchor for {label}; found {count}')
    return text.replace(old, new, 1)

for item in PATCHES:
    path = ROOT / item['file']
    raw = path.read_bytes().decode('utf-8')
    newline = '\r\n' if '\r\n' in raw else '\n'
    text = apply_patch(path, item['old'], item['new'], item['marker'], item['label'])
    path.write_bytes(text.replace('\n', newline).encode('utf-8'))
print('Applied Idle Game Dev and Marketflip preview patches.')
