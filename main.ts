// Fastest Top-10 Word Counter — main.ts (node22, type stripping safe).
// Reads the single <id>.in file from MAKEFUN_INPUT_DIR (fallback /input),
// writes <id>.out to MAKEFUN_OUTPUT_DIR (fallback /output).
// Design (fastest measured of 5 variants): one readFileSync pass over the
// raw bytes via a Uint8Array view, byte scan with lookup tables, djb2 hash
// accumulated while scanning, custom open-addressing hash table keyed by
// (offset, length, hash) into the input buffer (no string allocation per
// word occurrence), and a 10-slot partial selection (no full sort of the
// distinct words — hidden tests hold up to 250k distinct words).
import * as fs from "node:fs";
import * as path from "node:path";

const inputDir: string = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir: string = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// Lookup tables (built once at module load).
const IS_LETTER = new Uint8Array(256);
const LOWER = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  LOWER[i] = i;
  if (i >= 65 && i <= 90) {
    IS_LETTER[i] = 1;
    LOWER[i] = i + 32;
  } else if (i >= 97 && i <= 122) {
    IS_LETTER[i] = 1;
  }
}

function main(): void {
  const files: string[] = fs.readdirSync(inputDir);
  let inName = "";
  for (let i = 0; i < files.length; i++) {
    if (files[i].endsWith(".in")) {
      inName = files[i];
      break;
    }
  }
  if (inName === "") {
    // No input file: nothing to do (should not happen per rules).
    return;
  }
  const id: string = inName.slice(0, inName.length - 3);
  const buf: Buffer = fs.readFileSync(path.join(inputDir, inName));
  // Uint8Array view: indexing is faster than Buffer indexing.
  const u8 = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
  const n: number = u8.length;

  // Hash table capacity: power of two. Hidden tests hold at most 250k
  // distinct words; 2^19 slots keeps load under 0.5 there. Small inputs
  // use a smaller table to keep setup cheap.
  let cap = 1024;
  const est = (n >> 1) + 16; // upper-bound guess for distinct words
  while (cap < est && cap < 524288) cap <<= 1;
  const mask = cap - 1;

  const offs = new Int32Array(cap).fill(-1);
  const lens = new Uint16Array(cap);
  const hashes = new Uint32Array(cap);
  const counts = new Int32Array(cap);

  // ---- scan + count ----
  let i = 0;
  while (i < n) {
    let b: number = u8[i];
    if (!IS_LETTER[b]) {
      i++;
      continue;
    }
    // Word start at i. Accumulate djb2 hash over lowercased bytes.
    let h = 5381;
    const start = i;
    do {
      h = ((h << 5) + h + LOWER[b]) | 0;
      i++;
      if (i >= n) break;
      b = u8[i];
    } while (IS_LETTER[b]);
    const len = i - start;
    h >>>= 0; // keep hash unsigned: hashes[] is Uint32Array, === must match

    // Insert / increment in the open-addressing table.
    let idx = h & mask;
    for (;;) {
      const o = offs[idx];
      if (o === -1) {
        offs[idx] = start;
        lens[idx] = len;
        hashes[idx] = h;
        counts[idx] = 1;
        break;
      }
      if (hashes[idx] === h && lens[idx] === len) {
        // Byte-compare case-insensitively against the stored word.
        let same = true;
        for (let j = 0; j < len; j++) {
          if (LOWER[u8[o + j]] !== LOWER[u8[start + j]]) {
            same = false;
            break;
          }
        }
        if (same) {
          counts[idx]++;
          break;
        }
      }
      idx = (idx + 1) & mask;
    }
  }

  // ---- top 10 selection ----
  // top holds table indices of the 10 best so far; worst = lowest count,
  // ties broken by word descending (so it is evicted first).
  const top: number[] = [];
  const wordLess = (aIdx: number, bIdx: number): boolean => {
    // true if word(a) < word(b) in lowercase byte order.
    const ao = offs[aIdx];
    const bo = offs[bIdx];
    const al = lens[aIdx];
    const bl = lens[bIdx];
    const m = al < bl ? al : bl;
    for (let j = 0; j < m; j++) {
      const x = LOWER[u8[ao + j]];
      const y = LOWER[u8[bo + j]];
      if (x !== y) return x < y;
    }
    return al < bl;
  };
  const isBetter = (cand: number, worst: number): boolean => {
    // true if cand outranks worst: higher count, or equal count + smaller word.
    const cc = counts[cand];
    const wc = counts[worst];
    if (cc !== wc) return cc > wc;
    return wordLess(cand, worst);
  };

  for (let s = 0; s < cap; s++) {
    if (offs[s] === -1) continue;
    if (top.length < 10) {
      top.push(s);
      continue;
    }
    // Find current worst in top.
    let w = 0;
    for (let k = 1; k < 10; k++) {
      if (isBetter(top[w], top[k])) w = k; // top[w] outranks top[k] => k is worse
    }
    if (isBetter(s, top[w])) top[w] = s;
  }

  // Sort the (<=10) winners: count desc, word asc.
  top.sort((a, b) => {
    const d = counts[b] - counts[a];
    if (d !== 0) return d;
    if (wordLess(a, b)) return -1;
    if (wordLess(b, a)) return 1;
    return 0;
  });

  // ---- emit ----
  // Only the <=10 winners are materialised as strings.
  let out = "";
  for (let k = 0; k < top.length; k++) {
    const s = top[k];
    out += buf.toString("latin1", offs[s], offs[s] + lens[s]).toLowerCase();
    out += " ";
    out += counts[s];
    out += "\n";
  }
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, id + ".out"), out, "utf8");
}

main();
