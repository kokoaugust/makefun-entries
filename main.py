import os

TEXT = """ICED MATCHA LATTE (350ml)
Matcha ceremonial 4g, air 80C 60g, susu segar 4C 200g, sirup gula 12g, es batu 80g.
1) Ayak matcha. Campur 20g air jadi pasta, whisk bentuk M 20 dtk, tambah 40g air, whisk 10 dtk sampai berbusa halus.
2) Gelas: es+susu+sirup, aduk. Tuang matcha perlahan di atas sendok untuk layer hijau bersih.
Tip tajam: jangan >85C (pahit). Rasio 1:15 matcha:air pekat tanpa gumpal; susu dingin menjaga layer tidak pecah."""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
print(TEXT)
print(f"\n[{len(TEXT)} chars]")
