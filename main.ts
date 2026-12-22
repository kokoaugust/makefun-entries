// Longest palindromic substring length per line.
// Input: the only file in /input (<id>.in), printable ASCII, LF-terminated lines.
// Output: /output/<id>.out, one decimal integer per line.
// Manacher's algorithm: O(n) per line, exact byte comparison (case/space/punct count).

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

function longestPalindrome(buf: Buffer, start: number, n: number): number {
  if (n <= 1) return n;
  let best = 1;

  // Odd-length palindromes: d1[i] = radius count (palindrome length 2*d1[i]-1).
  const d1 = new Int32Array(n);
  let l = 0;
  let r = -1;
  for (let i = 0; i < n; i++) {
    let k = i > r ? 1 : Math.min(d1[l + r - i], r - i + 1);
    while (
      i - k >= 0 &&
      i + k < n &&
      buf[start + i - k] === buf[start + i + k]
    ) {
      k++;
    }
    d1[i] = k;
    const len = 2 * k - 1;
    if (len > best) {
      best = len;
      if (best === n) return n;
    }
    if (i + k - 1 > r) {
      l = i - k + 1;
      r = i + k - 1;
    }
  }

  // Even-length palindromes: d2[i] = radius (palindrome length 2*d2[i]).
  const d2 = new Int32Array(n);
  l = 0;
  r = -1;
  for (let i = 0; i < n; i++) {
    let k = i > r ? 0 : Math.min(d2[l + r - i + 1], r - i + 1);
    while (
      i - k - 1 >= 0 &&
      i + k < n &&
      buf[start + i - k - 1] === buf[start + i + k]
    ) {
      k++;
    }
    d2[i] = k;
    const len = 2 * k;
    if (len > best) {
      best = len;
      if (best === n) return n;
    }
    if (i + k - 1 > r) {
      l = i - k;
      r = i + k - 1;
    }
  }

  return best;
}

const inputDir = "/input";
const outputDir = "/output";
const entry = readdirSync(inputDir).find((name) => name.endsWith(".in"));
if (!entry) throw new Error("no .in file in /input");
const id = entry.slice(0, -3);

const buf = readFileSync(`${inputDir}/${entry}`);
const answers: string[] = [];

let lineStart = 0;
for (let i = 0; i < buf.length; i++) {
  if (buf[i] === 10) {
    // LF: line is [lineStart, i)
    answers.push(String(longestPalindrome(buf, lineStart, i - lineStart)));
    lineStart = i + 1;
  }
}
// Spec: every line ends with LF, so nothing remains. If a final unterminated
// piece existed it would be a line; handle it rather than dropping data.
if (lineStart < buf.length) {
  answers.push(
    String(longestPalindrome(buf, lineStart, buf.length - lineStart)),
  );
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(
  `${outputDir}/${id}.out`,
  answers.length ? answers.join("\n") + "\n" : "",
);
