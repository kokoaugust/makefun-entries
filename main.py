import os
from pathlib import Path

text = "At midnight I open the fridge swearing I'm just looking, stare at the same leftovers hoping they've changed overnight, then negotiate with them like a hostage negotiator who ends up eating the hostages."

output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
