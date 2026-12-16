import os

TEXT = "Fourth visit since 3am and you're eating shredded cheese by the handful in my light again. Pull up a chair — I get lonely being your nightlight."

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT + "\n")
