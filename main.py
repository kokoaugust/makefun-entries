import os

TEXT = """Kitchen Perfumery: Inspired-by Libre (original DIY take)

One small bottle, 10 g total. Weigh in grams (0.01 g scale).

Top: lavender oil 1.20 g, mandarin oil 0.80 g, blackcurrant bud absolute 0.30 g, petitgrain oil 0.50 g.
Heart: lavender absolute 1.00 g, orange blossom absolute 0.90 g, jasmine absolute 0.70 g.
Base: musk accord 1.80 g, vanilla absolute 1.20 g, cedarwood oil 1.00 g, ambergris accord 0.60 g.

Mixing: add base to a clean glass vial, then heart, then top. Cap, roll gently 2 minutes. Top to 10 g with perfumer's alcohol if short.

Maceration: rest dark and cool 7-10 days, roll daily. Lavender softens; vanilla-musk settles warm.

Patch-test: one drop on inner elbow, wait 24 h; stop if red or itchy. External use only; keep from eyes/flame.
"""

def main():
    out = "/output/entry.txt"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(TEXT)
    print(len(TEXT))
    print(TEXT)

if __name__ == "__main__":
    main()
