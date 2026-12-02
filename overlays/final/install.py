from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[2]
base=Path(__file__).resolve().parent
for tree in ("scripts","tests"):
 for p in (base/tree).rglob("*"):
  if p.is_file() and "__pycache__" not in p.parts:
   q=root/p.relative_to(base);q.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,q)
print("Installed isolated integration overlay")
