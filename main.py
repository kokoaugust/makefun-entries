import os

ENTRY = """INSTANT PER-PERSON TOTALS FROM A RAW LOG (Google Sheets & Excel 365)

Paste in D2:
=LET(a,FILTER(A2:A,A2:A<>""),b,FILTER(B2:B,A2:A<>""),u,SORT(UNIQUE(a)),HSTACK(u,MAP(u,LAMBDA(x,SUMPRODUCT((a=x)*b)))))

Input A2:B7          Result spills from D2
Ana | 120            Ana | 150
Ben | 80             Ben | 100
Ana | 30             Cid | 50
(blank) | 999
Cid | 50
Ben | 20
Duplicate names merge into one sorted row each; the blank-name 999 is dropped.

When: a sales or expense log you re-total every month. Paste once — every new row joins automatically; no pivot table to rebuild, no SUMIF dragged down 500 rows.

Error checklist:
- #VALUE! — column B holds text like "30 pcs"; store plain numbers.
- A name appears twice — "Ana " (trailing space) is not "Ana"; clean names with TRIM.
- #SPILL! (Excel) — cells under or right of D2 are not empty; clear them.
- Totals look wrong — keep headers in row 1; the ranges start at row 2 so the header is never summed.
- Blank-name rows are ignored; a blank amount counts as 0.
"""

os.makedirs("/output", exist_ok=True)
with open("/output/entry.txt", "w", encoding="utf-8") as f:
    f.write(ENTRY)
