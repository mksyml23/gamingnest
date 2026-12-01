#!/usr/bin/env python3
"""Apply reviewed points-preview corrections after recovery and build patches."""
from pathlib import Path
import subprocess
root = Path(__file__).resolve().parent.parent
patch = root / "recovery/game-points-updates.patch"
cmd = ["git", "apply", "--whitespace=nowarn"]
if subprocess.run(cmd + ["--reverse", "--check", str(patch)], cwd=root, capture_output=True).returncode == 0:
    print("Game point corrections already applied.")
else:
    subprocess.run(cmd + ["--check", str(patch)], cwd=root, check=True)
    subprocess.run(cmd + [str(patch)], cwd=root, check=True)
    print("Game point corrections applied.")
