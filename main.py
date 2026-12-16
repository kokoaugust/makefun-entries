import os

TEXT = """Mahogany Teakwood-Inspired Soy Candle
Original home blend from public notes only: rich mahogany, black teakwood, dark oak, frosted lavender.

Makes 1 x 250 ml jar (70 mm wide); fill 216 g
- Soy wax flakes: 200 g
- Fragrance 16 g (8% of wax): mahogany-type oil 6 g, black teakwood-type oil 5 g, dark oak-type oil 3 g, frosted lavender oil 2 g
- Wick: 1 ECO-12 cotton wick on a sticker

Method
1. Warm the clean jar. Stick the wick dead-centre; hold it upright with a wick bar.
2. Melt wax in a double boiler to 75C; remove from heat.
3. At 65C add fragrance; stir slowly 2 minutes to bind without bubbles. Lavender is the cool top lift, mahogany/teakwood the warm body, oak the depth.
4. Pour slowly at 57C to 12 mm below the rim. Tap gently to release bubbles, re-centre wick, leave undisturbed 24 hours.
5. Lid after 24 hours; cure 10 days before first burn for fuller throw.

Safety: trim wick to 6 mm before every burn, burn max 3 hours, never leave unattended, stop at 12 mm wax left.
"""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
