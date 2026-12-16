import os

TEXT = """1. Minutes 0-2: ladle 1 litre soup into a jug; set aside. Pour 750 ml hot water into pot.
2. Add 200 g small diced potato, 150 g diced carrot. Simmer 8 minutes, add 100 g frozen peas, simmer 2 minutes more.
3. Stir back jug soup 250 ml at a time, tasting each time. Stop when salt tastes right; freeze leftovers.
4. Stir in 2 tsp lemon juice or vinegar, 1 tsp sugar, 1 tbsp butter or oil. Simmer 2 minutes; taste again.
5. Serve over plain rice, noodles or bread; no salt on table.
Why it works: more water and unsalted vegetables spread the salt through more food; acid, sweetness and fat soften saltiness."""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
