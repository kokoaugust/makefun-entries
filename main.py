from pathlib import Path
import os

text = "Sorry, my calendar said optional, so I sent my spirit while my body took a deeply committed nap."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
