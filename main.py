from pathlib import Path
import os
text = "Sorry I'm late — I spent 20 minutes proving to my neighbor's toddler that I, not the spoon, was in charge, and I won on a technicality."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
