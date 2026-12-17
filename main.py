import os

TEXT = """Velvet Vanilla & Toasted Coffee Room Mist

Ingredients: 250 ml distilled water, 1 tsp finely ground medium-roast coffee, 1/2 tsp pure vanilla extract, 1/4 tsp fine sea salt, 2 drops cedarwood oil (optional).

Method: 1) Heat water to 60C, add coffee, steep 10 minutes. 2) Strain twice through a paper filter until clear. 3) Stir in vanilla, salt and cedarwood until blended. 4) Rest 30 minutes for flavours to marry, then pour into a 300 ml spray bottle. 5) Shake gently, mist 3-4 sprays into the room centre, away from fabrics.

Scent: Plush vanilla bean over warm toasted coffee, lifted by dry cedar. Balanced, serene and quietly luxurious - a boutique cafe at first light. Refrigerate, use within 7 days."""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
print(f"Wrote {len(TEXT)} chars to /output/entry.txt")
