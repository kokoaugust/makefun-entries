import os

line = "Nek, saya data analyst: kerja saya ngitungin belanjaan orang di internet kayak bendahara arisan, terus bikin grafik biar bos kelihatan pintar."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(line + "\n")

print(line)
print(f"words={len(line.split())} chars={len(line)}")
