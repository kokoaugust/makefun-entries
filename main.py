from pathlib import Path
import os

text = "Hi family, it's your fridge at 2 AM: this is the fourth visit, and the leftovers still haven't magically turned into pizza since visit three."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
