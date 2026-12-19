import os
from pathlib import Path

text = "I'm not the emergency contact — I am the emergency. My human's on vacation, so I'm in charge. Urgent means empty bowl or stolen sunbeam. Everything else gets knocked off the table."
output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
print(text)
