import { readdirSync, readFileSync, writeFileSync } from "fs";

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inputDir)[0];
const data = readFileSync(inputDir + "/" + name);

const stack = new Uint8Array(40001);
let depth = 0;
let ok = true;
const out: string[] = [];

for (let i = 0; i < data.length; i++) {
  const b = data[i];
  if (b === 10) {
    out.push(ok && depth === 0 ? "true" : "false");
    depth = 0;
    ok = true;
  } else if (b === 40) {
    stack[depth++] = 41;
  } else if (b === 91) {
    stack[depth++] = 93;
  } else if (b === 123) {
    stack[depth++] = 125;
  } else if (b === 41 || b === 93 || b === 125) {
    if (depth === 0 || stack[--depth] !== b) ok = false;
  }
}

writeFileSync(
  outputDir + "/" + name.replace(/\.in$/, ".out"),
  out.length ? out.join("\n") + "\n" : ""
);
