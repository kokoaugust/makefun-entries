from pathlib import Path

text = "Dear Human, per my last meow, I resign as your house cat effective immediately: 6 a.m. yowling, litter duty, and delayed feedings are unacceptable."

output = Path("/output/entry.txt")
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text + "\n", encoding="utf-8")
print(text)
