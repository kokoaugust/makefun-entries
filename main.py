TEXT = """Midnight Miso-Honey Crispy Rice Cake

Ingredients (exactly 3): 1 leftover rice cake, 1 tsp white miso paste, 1 tsp honey.

Microwave 20 seconds until edges crisp and center turns chewy. Spread miso thin like butter, drizzle honey in a zigzag. No pan, no plate — eat hot in 2 minutes: salty umami hits first, then warm honey sweetness, crunchy rim against soft chew. A tiny half-asleep salted caramel, from three things already in the cupboard."""

def main():
    import os
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)

if __name__ == "__main__":
    main()
