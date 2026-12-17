import os

text = """Formula: [Name], [metric + result] in [timeframe] for [company] without [main pain]
Example: Maya, 12% more demos in 30 days for Lumen without extra ad spend"""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(text)

words = len(text.split())
chars = len(text)
print(text)
print(f"---\nWords: {words}\nChars: {chars}")
