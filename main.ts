import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const inName = readdirSync(inDir)[0];
const rows = JSON.parse(readFileSync(inDir + '/' + inName, 'utf8'));

// Trie of key paths in parallel arrays: childMaps[n] is a null-prototype
// object mapping a key to the child node id for paths through that key,
// nodeNames[n] is the full dotted column name for the path, nodeCols[n] its
// column index once seen as a leaf (-1 until then). Column identity is the
// dotted name itself, so a dotted key and the matching nested path share one
// column through colByName. The trie avoids rebuilding (and rehashing) the
// dotted name for every leaf: only the first sight of a path builds it.
const colNames = [];
const colByName = Object.create(null);
const childMaps = [Object.create(null)];
const nodeNames = [''];
const nodeCols = [-1];

const entryCols = [];
const entryCells = [];
const rowStarts = [];

const NEED_QUOTE = /[",\r\n]/;

function escapeField(s) {
  if (!NEED_QUOTE.test(s)) return s;
  return s.indexOf('"') < 0 ? '"' + s + '"' : '"' + s.replaceAll('"', '""') + '"';
}

function walk(obj, nid) {
  const m = childMaps[nid];
  const keys = Object.keys(obj);
  for (let ki = 0; ki < keys.length; ki++) {
    const key = keys[ki];
    const v = obj[key];
    let cid = m[key];
    if (cid === undefined) {
      cid = childMaps.length;
      m[key] = cid;
      childMaps.push(Object.create(null));
      nodeNames.push(nid === 0 ? key : nodeNames[nid] + '.' + key);
      nodeCols.push(-1);
    }
    const t = typeof v;
    let cell;
    if (t === 'object') {
      if (v === null) {
        cell = '';
      } else if (Array.isArray(v)) {
        cell = v.length === 0 ? '[]' : escapeField(JSON.stringify(v));
      } else {
        walk(v, cid);
        continue;
      }
    } else if (t === 'string') {
      cell = v === '' ? '' : escapeField(v);
    } else if (t === 'number') {
      cell = '' + v;
    } else {
      cell = v ? 'true' : 'false';
    }
    let col = nodeCols[cid];
    if (col < 0) {
      const name = nodeNames[cid];
      const seen = colByName[name];
      if (seen === undefined) {
        col = colNames.length;
        colByName[name] = col;
        colNames.push(name);
      } else {
        col = seen;
      }
      nodeCols[cid] = col;
    }
    entryCols.push(col);
    entryCells.push(cell);
  }
}

for (let i = 0; i < rows.length; i++) {
  rowStarts.push(entryCols.length);
  walk(rows[i], 0);
}
rowStarts.push(entryCols.length);

const nCols = colNames.length;
const sortedNames = colNames.slice().sort();
const sortedPos = new Int32Array(nCols);
for (let i = 0; i < nCols; i++) sortedPos[colByName[sortedNames[i]]] = i;
// Rewrite entry columns as sorted positions once, so the per-row ordering
// below compares positions directly.
for (let i = 0; i < entryCols.length; i++) entryCols[i] = sortedPos[entryCols[i]];

const commas = [''];
for (let i = 1; i <= nCols; i++) commas.push(commas[i - 1] + ',');

const parts = [];
{
  let header = '';
  for (let i = 0; i < nCols; i++) {
    if (i > 0) header += ',';
    header += escapeField(sortedNames[i]);
  }
  parts.push(header + '\n');
}

// Order each row's entries by sorted position (insertion sort in place;
// rows hold few entries) and emit the gaps between them from the prebuilt
// comma runs, so a row of mostly empty cells costs a handful of
// concatenations instead of one per column.
for (let r = 0; r < rows.length; r++) {
  const start = rowStarts[r];
  const end = rowStarts[r + 1];
  if (start === end) {
    parts.push(nCols > 0 ? commas[nCols - 1] + '\n' : '\n');
    continue;
  }
  for (let i = start + 1; i < end; i++) {
    const p = entryCols[i];
    const cell = entryCells[i];
    let j = i - 1;
    while (j >= start && entryCols[j] > p) {
      entryCols[j + 1] = entryCols[j];
      entryCells[j + 1] = entryCells[j];
      j--;
    }
    entryCols[j + 1] = p;
    entryCells[j + 1] = cell;
  }
  let prev = entryCols[start];
  let line = commas[prev] + entryCells[start];
  for (let i = start + 1; i < end; i++) {
    const p = entryCols[i];
    line += commas[p - prev] + entryCells[i];
    prev = p;
  }
  line += commas[nCols - 1 - prev] + '\n';
  parts.push(line);
}

const outName = inName.endsWith('.in') ? inName.slice(0, -3) + '.out' : inName + '.out';
writeFileSync(outDir + '/' + outName, parts.join(''));
