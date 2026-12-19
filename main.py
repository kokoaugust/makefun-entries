from pathlib import Path
import os

text = "Bug: App lost all 47 of my tabs right after I clicked 'Close all tabs,' closed the browser, and cleared my history — please bring them back"
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
