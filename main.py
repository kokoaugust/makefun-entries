from pathlib import Path
import os

text = "I took 'just cut your own hair, it's easy' — $60 to fix it, 3 weeks hiding in a beanie, and my passport photo still looks like a mugshot."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
