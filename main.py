TEXT = """Subject lines (pick one):
1. {{first_name}} — {{company}} / {{pain_point}}?
2. {{trigger}} at {{company}} → one fix
3. How {{similar_company}} cut {{pain_point}} by {{result}}
4. 2-min demo for {{company}}?

Hi {{first_name}},

Noticed {{company}} is {{trigger}} — teams like yours often struggle with {{pain_point}}.

We helped {{similar_company}} {{result}} with {{product}}: {{one_line_benefit}}. Live in {{timeframe}}, no long setup.

Open to a 2-min demo built for {{company}}? Reply "send" and it's yours — no call needed. Prefer live? I'm free {{day}} {{time}}.

— {{your_name}}, {{your_title}} at {{your_company}}

Follow-up (3 days later):
Hi {{first_name}}, bumping this — still want that 2-min demo for {{company}}? If {{pain_point}} isn't a priority now, reply "later" and I'll check back next quarter.
"""

import os

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(TEXT)
