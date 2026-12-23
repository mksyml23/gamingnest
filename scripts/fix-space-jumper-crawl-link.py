from pathlib import Path

homepage = Path(__file__).resolve().parent.parent / "soepgames/index.html"
old = b"<li><a href=\"/games/angryflap.html\">Play Space Jumper</a></li>"
new = b"<li><a href=\"/space-jumper\">Play Space Jumper</a></li>"
source = homepage.read_bytes()
if source.count(old) == 1 and source.count(new) == 0:
    homepage.write_bytes(source.replace(old, new, 1))
elif source.count(old) == 0 and source.count(new) == 1:
    pass
else:
    raise RuntimeError("Unexpected Space Jumper homepage link; no changes made")
print("Verified Space Jumper homepage link")
