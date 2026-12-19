from pathlib import Path
import os

text = """Black Opium-Inspired Perfume (30 ml, beginner)
Use fragrance-grade materials only; never raw kitchen oils/spices.

Grams:
Perfumer's alcohol 24.00
DPG 2.00
Coffee CO2/absolute 0.90
Vanilla absolute 0.80
Jasmine absolute 0.40
Orange blossom absolute 0.35
Pear accord 0.45
Pink pepper EO 0.25
Patchouli EO 0.30
Cedarwood EO 0.35
Fragrance total 3.80 g (~12.7%). Coffee+vanilla lead; white flowers heart; pear+pink pepper open; patchouli+cedar close.

Mix:
1. Clean glass bottle: add DPG + base (patchouli, cedar, vanilla, coffee). Swirl 1 min, rest 10 min.
2. Add heart (jasmine, orange blossom); swirl.
3. Add top (pear, pink pepper); swirl.
4. Add alcohol slowly, cap, shake 30 sec. Rest 24h, shake daily 3 days.

Maceration/curing: dark, cool 18-22C, 2-4 weeks; shake every 2-3 days. Blotter-test week 2; cure 1 extra week if sharp.

Safety: patch test inside elbow, wait 24h; skip if red/itchy/burning. Keep fragrance <=15% on skin; avoid eyes, broken skin, pregnancy. Stop if irritated."""

output = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")) / "entry.txt"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
os.chmod(output, 0o644)
