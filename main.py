import os

code = """// main.mjs - CSV dedupe: header once, then each data row's first occurrence.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
const id = process.argv[2] ?? readdirSync('/input').find(f => f.endsWith('.in')).slice(0, -3);
const lines = readFileSync(`/input/${id}.in`, 'utf8').split('\\n');
if (lines.at(-1) === '') lines.pop(); // ignore a single trailing empty line
const seen = new Set();
const out = [lines[0] ?? '']; // header, unchanged
for (let i = 1; i < lines.length; i++) {
  const before = seen.size;
  seen.add(lines[i]); // one lookup per row: size grows only on first sight
  if (seen.size > before) out.push(lines[i]);
}
mkdirSync('/output', { recursive: true });
writeFileSync(`/output/${id}.out`, out.join('\\n') + '\\n'); // every line ends in \\n
"""

out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
os.makedirs(out_dir, exist_ok=True)
path = os.path.join(out_dir, "entry.txt")
with open(path, "w", encoding="utf-8") as f:
    f.write(code)
os.chmod(path, 0o644)
