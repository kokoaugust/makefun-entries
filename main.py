import os

CARD = """Midnight Pantry Rescue: Crispy Chickpea Peanut Noodles
Serves 1 | 12 min

INGREDIENTS
90 g dried noodles; 120 g canned chickpeas, drained (1/2 can); 50 g frozen peas; 1 tsp oil; 1/4 tsp garlic powder; pinch salt.
Sauce: 2 tbsp peanut butter (32 g), 1 tbsp soy sauce (15 ml), 1 tsp vinegar/lime (5 ml), 1 tsp sugar (5 g), 1 tsp chili crisp, 45-60 ml hot noodle water.

METHOD
1. Boil noodles in salted water till just tender; add peas last 60 sec. Save 60 ml water, drain.
2. Heat oil medium-high; fry chickpeas in one layer 4-5 min, shaking once, till golden-crisp. Season.
3. Whisk sauce, adding hot water 1 tbsp at a time till glossy (3-4 tbsp total).
4. Toss noodles + peas in sauce 30 sec; loosen 1 tsp at a time if clumping. Top with chickpeas.
Taste: salty, nutty, bright, warm heat; add 1/2 tsp vinegar if flat.

PRO TIP
Towel-dry chickpeas 2 min first: wet ones steam soft, dry ones blister and stay crunchy on saucy noodles.
"""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(CARD)
print(len(CARD))
print(CARD)
