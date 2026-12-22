from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
for step in ("work/qa/icons.py", "work/package.py"):
    subprocess.run([sys.executable, step], cwd=root, check=True)
