import * as fs from "node:fs";
import * as path from "node:path";

const KEY_RE = /(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const CARD_RE = /\b(?:\d{4}[- ]?){3}\d{4}\b/g;

// Fast paths preserve exact regex semantics: a pattern cannot match
// when its mandatory trigger character is absent. latin1 round-trips
// every byte 0-255 exactly, so non-matching bytes stay byte-identical
// (all three patterns are pure ASCII).
function redact(text: string): string {
  let out = text;
  if (out.includes("_")) out = out.replace(KEY_RE, "[KEY]");
  if (out.includes("@")) out = out.replace(EMAIL_RE, "[EMAIL]");
  if (/\d/.test(out)) out = out.replace(CARD_RE, "[CARD]");
  return out;
}

fs.mkdirSync("/output", { recursive: true });

function processOne(id: string): void {
  const inPath = path.join("/input", `${id}.in`);
  const outPath = path.join("/output", `${id}.out`);
  const data = fs.readFileSync(inPath, "latin1");
  fs.writeFileSync(outPath, redact(data), "latin1");
}

const argId = process.argv[2];
if (argId) {
  processOne(argId);
} else {
  const files = fs.readdirSync("/input").filter((f) => f.endsWith(".in"));
  for (const f of files) {
    processOne(f.slice(0, -3));
  }
}
