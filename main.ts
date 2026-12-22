// For each input line, output the length of its longest palindromic substring.
// Input: the single <id>.in file in /input (printable ASCII, LF-terminated lines).
// Output: /output/<id>.out with one decimal integer per line.
// Manacher's algorithm gives O(n) time per line; bytes are compared exactly,
// so case, spaces, and punctuation all matter.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

function longestPalindrome(buf: Buffer, start: number, n: number): number {
  if (n <= 1) return n;

  let best = 1;

  // Odd-length palindromes: d1[i] is the radius count around center i,
  // so the palindrome centered there has length 2 * d1[i] - 1.
  const d1 = new Int32Array(n);
  let left = 0;
  let right = -1;
  for (let i = 0; i < n; i++) {
    let k = i > right ? 1 : Math.min(d1[left + right - i], right - i + 1);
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
    if (i + k - 1 > right) {
      left = i - k + 1;
      right = i + k - 1;
    }
  }

  // Even-length palindromes: d2[i] is the radius of the palindrome whose
  // center lies between i - 1 and i, giving length 2 * d2[i].
  const d2 = new Int32Array(n);
  left = 0;
  right = -1;
  for (let i = 0; i < n; i++) {
    let k = i > right ? 0 : Math.min(d2[left + right - i + 1], right - i + 1);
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
    if (i + k - 1 > right) {
      left = i - k;
      right = i + k - 1;
    }
  }

  return best;
}

const inputDir = "/input";
const outputDir = "/output";
// Sort so the choice is deterministic if /input ever holds more than one .in.
const entry = readdirSync(inputDir)
  .filter((name) => name.endsWith(".in"))
  .sort()[0];
if (!entry) throw new Error("no .in file in /input");
const id = entry.slice(0, -3);

const buf = readFileSync(`${inputDir}/${entry}`);
const answers: string[] = [];

let lineStart = 0;
for (let i = 0; i < buf.length; i++) {
  if (buf[i] === 10) {
    // LF terminates a line: the line is the byte range [lineStart, i).
    answers.push(String(longestPalindrome(buf, lineStart, i - lineStart)));
    lineStart = i + 1;
  }
}
// The spec says every line ends with LF. Still, treat any trailing
// unterminated bytes as a final line instead of silently dropping them.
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
