import os

ENTRY = """SAME-FACE FORMULA—MARA (swap FACE to reuse)
FACE LOCK (verbatim): Mara 29, heart face; wide-set almond hazel eyes, 1 eye-width apart; straight dark brows; small straight nose; full lower lip; 2mm mole left jaw; warm-olive porous skin; center-part chin bob, straight hairline.
STYLE+LIGHT LOCK (verbatim): photoreal editorial, 35mm grain; palette only #C98A5E/#2E4A3A/#E8DCC8/#7A2E2E; key softbox left 45° 4200K; rim #FFD9A0 back-R; fill -2 stops; med contrast, warm shadows.
TEMPLATE: "[FACE]+[STYLE+LIGHT], pose={3/4, chin level}, wardrobe={rust dress}, camera={85mm f/2.8 eye-level}, scene={...}; seed 481516; NEG: new face, plastic skin, extra fingers, blue, off-palette"
SCENES (locks frozen): 1) café, espresso, bokeh 2) rainy market, umbrella 3) rooftop dusk, haze
CHECKLIST—any NO=fail; reroll seed, fix that slot: likeness drift: mole/eye-gap/brow=ref? light mismatch: key left, rim warm right? palette creep: 4 hexes? texture: pores+grain, no plastic? eyes/hands: symmetric, 5 fingers?"""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(ENTRY)
