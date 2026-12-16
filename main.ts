import fs from 'node:fs';

// Top-10 word frequency: words are runs of [a-z]; order by count desc, then
// lexicographic (byte) asc. Single pass over the file bytes: words of up
// to 4 letters count in a direct base-26 counter array, words of 5-6
// letters in a hash table keyed by an injective packed integer, and
// longer words in the same table keyed by a mixed polynomial hash with a
// full byte compare on every hash match, so hash collisions can never
// merge distinct words. No string is allocated per word occurrence.

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function nextPow2(x) {
  let p = 8192;
  while (p < x) p <<= 1;
  return p;
}

function solve(buf) {
  const n = buf.length;
  // Words of <= 4 letters index a direct counter array by their base-26
  // value: no hashing, no probing, one increment per occurrence.
  let dCount = null; // allocated on the first word of <= 4 letters
  const dList = [];
  const dStarts = [];
  const OFF = [0, 0, 26, 702, 18278];

  // One open-addressing table for words of 5+ letters. Words of 5-6
  // letters pack injectively into one int32 key (base-32 digits 1..26
  // behind a leading 1), stored in tHash: a probe hit needs only the
  // integer compare, never the word bytes. Longer words store a mixed
  // polynomial hash in tHash and get a full byte compare on every
  // hash match, so collisions can never merge distinct words.
  let size = nextPow2(Math.min(262144, Math.max(8192, n >> 3)));
  let tLimit = (size * 7 / 10) | 0;
  let mask = size - 1;
  let tHash = null; // table arrays allocated on the first word of 5+ letters
  let tStart = null;
  let tLen = null;
  let tCount = null;
  let distinct = 0;
  const tList = [];

  function initTable() {
    tHash = new Int32Array(size);
    tStart = new Int32Array(size);
    tLen = new Int32Array(size);
    tCount = new Int32Array(size);
  }

  function grow() {
    const oHash = tHash, oStart = tStart, oLen = tLen, oCount = tCount;
    size <<= 1;
    mask = size - 1;
    tLimit = (size * 7 / 10) | 0;
    tHash = new Int32Array(size);
    tStart = new Int32Array(size);
    tLen = new Int32Array(size);
    tCount = new Int32Array(size);
    tList.length = 0;
    for (let i = 0; i < oLen.length; i++) {
      const l = oLen[i];
      if (l === 0) continue;
      let idx;
      if (l <= 6) {
        let x = Math.imul(oHash[i], 0x9e3779b1);
        x ^= x >>> 15;
        idx = x & mask;
      } else {
        idx = oHash[i] & mask;
      }
      while (tLen[idx] !== 0) idx = (idx + 1) & mask;
      tHash[idx] = oHash[i];
      tStart[idx] = oStart[i];
      tLen[idx] = l;
      tCount[idx] = oCount[i];
      tList.push(idx);
    }
  }

  let i = 0;
  while (i < n) {
    // Skip separators (any byte that is not a-z).
    while (i < n) {
      const b = buf[i];
      if (b >= 97 && b <= 122) break;
      i++;
    }
    if (i >= n) break;
    const start = i;
    let len = 0;
    let v26 = 0;
    let key = 1;
    // Letters 1-4: build the base-26 index.
    while (len < 4 && i < n) {
      const b = buf[i];
      if (b < 97 || b > 122) break;
      len++;
      v26 = v26 * 26 + b - 97;
      i++;
    }
    if (len < 4 || i >= n || buf[i] < 97 || buf[i] > 122) {
      if (dCount === null) dCount = new Int32Array(475254);
      const idx = OFF[len] + v26;
      if (dCount[idx] === 0) {
        dList.push(idx);
        dStarts.push(start);
      }
      dCount[idx]++;
      continue;
    }
    // Letters 5-6: build the packed key from the first four letters,
    // then finish it.
    if (tHash === null) initTable();
    key = (((((1 << 5) + buf[start] - 96) << 5) + buf[start + 1] - 96) << 5) + buf[start + 2] - 96;
    key = (key << 5) + buf[start + 3] - 96;
    while (len < 6 && i < n) {
      const b = buf[i];
      if (b < 97 || b > 122) break;
      len++;
      key = (key << 5) + b - 96;
      i++;
    }
    if (len < 6 || i >= n || buf[i] < 97 || buf[i] > 122) {
      let x = Math.imul(key, 0x9e3779b1);
      x ^= x >>> 15;
      let idx = x & mask;
      for (;;) {
        const l = tLen[idx];
        if (l === len && tHash[idx] === key) { tCount[idx]++; break; }
        if (l === 0) {
          if (distinct >= tLimit) {
            grow();
            x = Math.imul(key, 0x9e3779b1);
            x ^= x >>> 15;
            idx = x & mask;
            continue;
          }
          tHash[idx] = key;
          tStart[idx] = start;
          tLen[idx] = len;
          tCount[idx] = 1;
          distinct++;
          tList.push(idx);
          break;
        }
        idx = (idx + 1) & mask;
      }
      continue;
    }
    // Letters 7+: polynomial hash seeded with the packed key.
    let h = key;
    while (i < n) {
      const b = buf[i];
      if (b < 97 || b > 122) break;
      h = Math.imul(h, 257) + b;
      len++;
      i++;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15;
    let idx = h & mask;
    for (;;) {
      const l = tLen[idx];
      if (l === 0) {
        if (distinct >= tLimit) {
          grow();
          idx = h & mask;
          continue;
        }
        tHash[idx] = h;
        tStart[idx] = start;
        tLen[idx] = len;
        tCount[idx] = 1;
        distinct++;
        tList.push(idx);
        break;
      }
      if (l === len && tHash[idx] === h) {
        const s = tStart[idx];
        // Long words often share a long prefix and differ late: compare
        // the last byte first, then the rest.
        let eq = buf[s + len - 1] === buf[start + len - 1];
        if (eq) {
          for (let k = 0; k < len - 1; k++) {
            if (buf[s + k] !== buf[start + k]) { eq = false; break; }
          }
        }
        if (eq) { tCount[idx]++; break; }
      }
      idx = (idx + 1) & mask;
    }
  }

  // Select top 10 by (count desc, word asc) with a tiny insertion list.
  const topS = new Int32Array(10);
  const topL = new Int32Array(10);
  const topC = new Int32Array(10);
  let nTop = 0;

  function cmpWord(s1, l1, s2, l2) {
    const m = l1 < l2 ? l1 : l2;
    for (let k = 0; k < m; k++) {
      const d = buf[s1 + k] - buf[s2 + k];
      if (d !== 0) return d;
    }
    return l1 - l2;
  }

  function consider(s, l, c) {
    if (nTop === 10) {
      const c9 = topC[9];
      if (c < c9) return;
      if (c === c9 && cmpWord(s, l, topS[9], topL[9]) >= 0) return;
    }
    let pos = nTop < 10 ? nTop : 9;
    while (pos > 0) {
      const pc = topC[pos - 1];
      if (c > pc || (c === pc && cmpWord(s, l, topS[pos - 1], topL[pos - 1]) < 0)) pos--;
      else break;
    }
    const lim = nTop < 10 ? nTop : 9;
    for (let j = lim; j > pos; j--) {
      topS[j] = topS[j - 1];
      topL[j] = topL[j - 1];
      topC[j] = topC[j - 1];
    }
    topS[pos] = s;
    topL[pos] = l;
    topC[pos] = c;
    if (nTop < 10) nTop++;
  }

  for (let j = 0; j < dList.length; j++) {
    const idx = dList[j];
    const c = dCount[idx];
    if (nTop === 10 && c < topC[9]) continue;
    consider(dStarts[j], idx < 26 ? 1 : idx < 702 ? 2 : idx < 18278 ? 3 : 4, c);
  }
  for (let j = 0; j < tList.length; j++) {
    const idx = tList[j];
    const c = tCount[idx];
    if (nTop === 10 && c < topC[9]) continue;
    consider(tStart[idx], tLen[idx], c);
  }

  let out = '';
  for (let i = 0; i < nTop; i++) {
    out += buf.toString('latin1', topS[i], topS[i] + topL[i]) + ' ' + topC[i] + '\n';
  }
  return out;
}

const names = fs.readdirSync(inDir).filter((x) => x.endsWith('.in')).sort();
for (const name of names) {
  const buf = fs.readFileSync(inDir + '/' + name);
  const out = solve(buf);
  const outPath = outDir + '/' + name.slice(0, -3) + '.out';
  try {
    fs.writeFileSync(outPath, out);
  } catch (e) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(outPath, out);
  }
}
