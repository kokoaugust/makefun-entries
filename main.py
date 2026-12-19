from pathlib import Path
import os

text = "Day three update: the five-minute task is now a long-term residency, ETA still five minutes, and I have started paying rent to the bug."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
