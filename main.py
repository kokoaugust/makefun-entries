import os

ENTRY = """My Bleu-Inspired Kitchen Perfume (10g oil blend)
Top 25%: lemon 1.6g, mint 0.9g
Heart 25%: grapefruit 1.4g, ginger 1.1g
Base 50%: cedarwood 2.0g, sandalwood 1.8g, incense 1.2g
Total oils: 10.0g. Fresh citrus-mint over a spicy heart and a dry woody-incense base.
1. On a 0.1g kitchen scale, weigh the base oils into a clean amber bottle, add the heart oils, then the top oils. Swirl for 1 minute.
2. Add 40g perfumer's alcohol, cap, and shake gently. This makes a 20% spray.
3. Label the date. Macerate for 2 weeks in a cool, dark cupboard, shaking once a day, then rest 2 more days. Store capped, away from heat and sun.
Patch test: dab a drop of the diluted spray on your inner arm, wait 24 hours, and stop using it if redness or itching appears."""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(ENTRY)
