#!/usr/bin/env python3
import os
import stat

NODE_CODE = """// Keep first record per id, sort by numeric id ascending.
const fs = require('fs');
// Read all stdin; input is always a valid JSON array.
const input = fs.readFileSync(0, 'utf8');
const records = JSON.parse(input);
// Map preserves first-seen: only set when id not yet present,
// so later duplicates (even with different data) are dropped.
const byId = new Map();
for (const r of records) {
  if (!byId.has(r.id)) byId.set(r.id, r);
}
// Numeric sort via < and >: negatives order correctly and
// safe-integer comparison avoids subtraction precision loss.
const out = [...byId.values()].sort((a, b) =>
  (a.id > b.id) - (a.id < b.id));
// Empty input gives []; stringify keeps every original field.
process.stdout.write(JSON.stringify(out));
"""

def main():
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "entry.txt")
    with open(path, "w", encoding="utf-8") as f:
        f.write(NODE_CODE)
    os.chmod(path, 0o644)

if __name__ == "__main__":
    main()
