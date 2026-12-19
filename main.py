import os
from pathlib import Path

text = "Weigh 60g coarse-ground coffee + 500g cold water (1:8.3) in jar. Steep 16h in fridge. Filter, never squeeze grounds—bitter! Serve 1:1 with cold water over ice."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
output.chmod(0o644)
