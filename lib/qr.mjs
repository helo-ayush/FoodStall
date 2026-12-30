// A compact QR encoder (byte mode, error level M, versions 1-10) so the stall can
// show UPI and menu codes without another dependency.
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ALIGN = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

const EXP = new Array(512),
  LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function errorWords(data, count) {
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => {
      next[j] ^= c;
      next[j + 1] ^= mul(c, EXP[i]);
    });
    gen = next;
  }
  const rest = data.concat(new Array(count).fill(0));
  for (let i = 0; i < data.length; i++) {
    const factor = rest[i];
    if (factor) gen.forEach((c, j) => (rest[i + j] ^= mul(c, factor)));
  }
  return rest.slice(data.length);
}

function codewords(bytes, version) {
  const capacity = TOTAL[version - 1] - ECC[version - 1] * BLOCKS[version - 1];
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, version > 9 ? 16 : 8);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8)
    data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0; data.length < capacity; pad++)
    data.push(pad % 2 ? 0x11 : 0xec);

  const count = BLOCKS[version - 1],
    short = Math.floor(capacity / count),
    longFrom = count - (capacity % count);
  const blocks = [];
  for (let i = 0, at = 0; i < count; i++) {
    const size = short + (i >= longFrom ? 1 : 0);
    const block = data.slice(at, at + size);
    at += size;
    blocks.push([block, errorWords(block, ECC[version - 1])]);
  }
  const out = [];
  for (let i = 0; i <= short; i++)
    for (const [d] of blocks) if (i < d.length) out.push(d[i]);
  for (let i = 0; i < ECC[version - 1]; i++)
    for (const [, e] of blocks) out.push(e[i]);
  return out;
}

const bch = (value, poly, degree) => {
  let rest = value << degree;
  const top = 31 - Math.clz32(poly);
  while (rest && 31 - Math.clz32(rest) >= top)
    rest ^= poly << (31 - Math.clz32(rest) - top);
  return (value << degree) | rest;
};

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(grid) {
  const n = grid.length;
  let score = 0,
    dark = 0;
  const lines = [...grid, ...grid.map((_, c) => grid.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    const text = line.map((v) => (v ? 1 : 0)).join("");
    for (const pattern of ["10111010000", "00001011101"])
      for (
        let at = text.indexOf(pattern);
        at >= 0;
        at = text.indexOf(pattern, at + 1)
      )
        score += 40;
  }
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      if (grid[r][c]) dark++;
      if (
        r < n - 1 &&
        c < n - 1 &&
        grid[r][c] === grid[r][c + 1] &&
        grid[r][c] === grid[r + 1][c] &&
        grid[r][c] === grid[r + 1][c + 1]
      )
        score += 3;
    }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let version = 1;
  while (
    version <= 10 &&
    bytes.length >
      TOTAL[version - 1] -
        ECC[version - 1] * BLOCKS[version - 1] -
        (version > 9 ? 3 : 2)
  )
    version++;
  if (version > 10) throw new Error("Too much text for a QR code.");
  const size = version * 4 + 17;
  const base = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (r, c, v) => {
    if (r >= 0 && c >= 0 && r < size && c < size) base[r][c] = v;
  };
  for (const [top, left] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ])
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(top + r, left + c, ring !== 2 && ring !== 4);
      }
  for (const r of ALIGN[version - 1])
    for (const c of ALIGN[version - 1]) {
      if (base[r][c] !== null) continue;
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++)
          set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Reserve the format and version areas before the data goes in.
  const format = (grid, value) => {
    for (let i = 0; i < 15; i++) {
      const bit = !!((value >>> i) & 1);
      if (i < 6) grid[i][8] = bit;
      else if (i < 8) grid[i + 1][8] = bit;
      else grid[size - 15 + i][8] = bit;
      if (i < 8) grid[8][size - 1 - i] = bit;
      else if (i < 9) grid[8][7] = bit;
      else grid[8][14 - i] = bit;
    }
    grid[size - 8][8] = true;
  };
  format(base, 0);
  if (version >= 7) {
    const value = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = !!((value >>> i) & 1),
        a = Math.floor(i / 3),
        b = size - 11 + (i % 3);
      base[a][b] = bit;
      base[b][a] = bit;
    }
  }

  const words = codewords(bytes, version);
  const cells = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const c of [right, right - 1])
        if (base[r][c] === null) cells.push([r, c]);
    }
  }
  let best, bestScore;
  MASKS.forEach((mask, id) => {
    const grid = base.map((row) => row.slice());
    cells.forEach(([r, c], i) => {
      const bit = !!((words[i >>> 3] >>> (7 - (i & 7))) & 1);
      grid[r][c] = bit !== mask(r, c);
    });
    format(grid, bch(id, 0x537, 10) ^ 0x5412);
    const score = penalty(grid);
    if (bestScore === undefined || score < bestScore) {
      best = grid;
      bestScore = score;
    }
  });
  return best;
}

export function qrPath(text) {
  const grid = qrMatrix(text);
  let d = "";
  grid.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on) d += "M" + (c + 4) + " " + (r + 4) + "h1v1h-1z";
    }),
  );
  return { d, size: grid.length + 8 };
}
// Version 10, the largest drawn above, holds 213 bytes. A Hindi letter takes
// nine of them in a link.
const LINK_BYTES = 213;
// Encodes for a link, stopping at a whole letter when the room runs out.
const fit = (text, room) => {
  let out = "";
  for (const letter of String(text)) {
    const next = encodeURIComponent(letter);
    if (out.length + next.length > room) break;
    out += next;
  }
  return out;
};
export const upiLink = ({ upi, payee, amount, note }) => {
  const head = "upi://pay?pa=" + encodeURIComponent(upi) + "&pn=";
  const tail =
    (amount ? "&am=" + amount.toFixed(2) : "") +
    "&cu=INR" +
    (note ? "&tn=" + fit(note, 40) : "");
  return (
    head + fit(payee || "Stall", LINK_BYTES - head.length - tail.length) + tail
  );
};
