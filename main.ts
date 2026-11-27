// THE WORLD — Friday, 27 November 2026 in one image.
// A broadsheet front page drawn entirely in code: hand-written PNG encoder,
// hand-written 5x7 bitmap font, vector panels, pictograms, seeded paper grain.
// No network, no external assets, fully deterministic (seeded PRNG only).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
type RGB = [number, number, number];
const PAPER: RGB = [244, 239, 226]; // newsprint off-white
const PAPER2: RGB = [238, 232, 214]; // slightly darker paper
const INK: RGB = [22, 22, 22];
const INKSOFT: RGB = [58, 58, 58];
const RED: RGB = [178, 34, 28];
const BLUE: RGB = [24, 58, 138];
const GREY: RGB = [120, 118, 110];
const SKY: RGB = [222, 232, 238];
const CREAM: RGB = [233, 235, 224];
const ROSE: RGB = [242, 230, 226];
const SLATE: RGB = [221, 227, 232];
const GOLD: RGB = [216, 164, 32];
const WHITE: RGB = [250, 248, 242];

// ---------------------------------------------------------------- seeded PRNG
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- CRC32 / PNG
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- canvas
class Canvas {
  w: number;
  h: number;
  buf: Uint8Array;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      this.buf[i * 3] = bg[0];
      this.buf[i * 3 + 1] = bg[1];
      this.buf[i * 3 + 2] = bg[2];
    }
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  get(x: number, y: number): RGB {
    const i = (y * this.w + x) * 3;
    return [this.buf[i], this.buf[i + 1], this.buf[i + 2]];
  }
  fill(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.px(xx, yy, c);
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fill(x, y, w, t, c);
    this.fill(x, y + h - t, w, t, c);
    this.fill(x, y, t, h, c);
    this.fill(x + w - t, y, t, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.fill(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB, filled: boolean): void {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        const d = x * x + y * y;
        if (filled ? d <= r * r : d <= r * r && d >= (r - 1) * (r - 1)) this.px(cx + x, cy + y, c);
      }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, filled: boolean): void {
    for (let y = -ry; y <= ry; y++) {
      for (let x = -rx; x <= rx; x++) {
        const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
        if (filled ? d <= 1 : d <= 1 && d >= 0.82) this.px(cx + x, cy + y, c);
      }
    }
  }
  poly(points: Array<[number, number]>, c: RGB): void {
    // scanline fill
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of points) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) this.px(x, y, c);
      }
    }
  }
}

// ---------------------------------------------------------------- 5x7 bitmap font
// Each glyph: 7 rows of 5 bits, written fresh here.
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
  d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "11110", "10001", "10001", "11110", "10000"],
  q: ["00000", "00000", "01111", "10001", "10001", "01111", "00001"],
  r: ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  t: ["01000", "01000", "11100", "01000", "01000", "01000", "00110"],
  u: ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "\u2014": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "*": ["00000", "00100", "10101", "01110", "10101", "00100", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "\u2022": ["00000", "00000", "00000", "01100", "01100", "00000", "00000"],
  "\u00d7": ["00000", "10001", "01010", "00100", "01010", "10001", "00000"],
  ">": ["10000", "01000", "00100", "00010", "00100", "01000", "10000"],
  "<": ["00001", "00010", "00100", "01000", "00100", "00010", "00001"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "@": ["01110", "10001", "10111", "10101", "10110", "10000", "01110"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "~": ["00000", "00000", "01001", "10110", "00000", "00000", "00000"],
};

function charWidth(scale: number): number {
  return 6 * scale;
}
function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * 6 * scale - scale;
}
function drawChar(c: Canvas, ch: string, x: number, y: number, s: number, col: RGB, bold = false): void {
  const g = FONT[ch] ?? FONT[" "];
  for (let r = 0; r < 7; r++) {
    const row = g[r];
    for (let colI = 0; colI < 5; colI++) {
      if (row[colI] === "1") {
        c.fill(x + colI * s, y + r * s, s, s, col);
        if (bold) c.fill(x + colI * s + 1, y + r * s, s, s, col);
      }
    }
  }
}
function drawText(c: Canvas, s: string, x: number, y: number, scale: number, col: RGB, bold = false): void {
  let cx = x;
  for (const ch of s) {
    drawChar(c, ch, cx, y, scale, col, bold);
    cx += charWidth(scale);
  }
}
function drawTextCentered(c: Canvas, s: string, cx: number, y: number, scale: number, col: RGB, bold = false): void {
  drawText(c, s, cx - Math.floor(textWidth(s, scale) / 2), y, scale, col, bold);
}
function wrapText(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur === "" ? w : cur + " " + w;
    if (textWidth(test, scale) <= maxW) {
      cur = test;
    } else {
      if (cur !== "") lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- small icons
function drawIcon(c: Canvas, kind: string, x: number, y: number, col: RGB): void {
  switch (kind) {
    case "war": {
      // starburst
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const x2 = Math.round(x + 5 + Math.cos(a) * 5);
        const y2 = Math.round(y + 5 + Math.sin(a) * 5);
        c.line(x + 5, y + 5, x2, y2, col, 1);
      }
      c.circle(x + 5, y + 5, 2, col, true);
      break;
    }
    case "pol": {
      // columned building
      c.poly([[x + 1, y + 4], [x + 5, y], [x + 9, y + 4]], col);
      c.rect(x + 1, y + 4, 9, 1, col);
      c.line(x + 2, y + 5, x + 2, y + 9, col, 1);
      c.line(x + 5, y + 5, x + 5, y + 9, col, 1);
      c.line(x + 8, y + 5, x + 8, y + 9, col, 1);
      c.fill(x + 1, y + 9, 9, 1, col);
      break;
    }
    case "health": {
      c.fill(x + 4, y + 1, 3, 9, col);
      c.fill(x + 1, y + 4, 9, 3, col);
      break;
    }
    case "econ": {
      c.circle(x + 5, y + 5, 5, col, false);
      drawText(c, "$", x + 3, y + 2, 1, col);
      break;
    }
    case "disaster": {
      c.line(x + 1, y + 2, x + 4, y + 2, col, 1);
      c.line(x + 4, y + 2, x + 6, y + 4, col, 1);
      c.line(x + 6, y + 4, x + 9, y + 4, col, 1);
      c.line(x + 1, y + 6, x + 4, y + 6, col, 1);
      c.line(x + 4, y + 6, x + 6, y + 8, col, 1);
      c.line(x + 6, y + 8, x + 9, y + 8, col, 1);
      break;
    }
    case "tech": {
      c.rect(x + 2, y + 2, 7, 7, col, 1);
      c.fill(x + 4, y + 4, 3, 3, col);
      c.line(x + 4, y, x + 4, y + 2, col, 1);
      c.line(x + 7, y, x + 7, y + 2, col, 1);
      c.line(x + 4, y + 9, x + 4, y + 11, col, 1);
      c.line(x + 7, y + 9, x + 7, y + 11, col, 1);
      c.line(x, y + 4, x + 2, y + 4, col, 1);
      c.line(x, y + 7, x + 2, y + 7, col, 1);
      c.line(x + 9, y + 4, x + 11, y + 4, col, 1);
      c.line(x + 9, y + 7, x + 11, y + 7, col, 1);
      break;
    }
    case "sport": {
      c.circle(x + 5, y + 5, 5, col, false);
      c.line(x + 1, y + 4, x + 9, y + 6, col, 1);
      c.line(x + 5, y, x + 6, y + 10, col, 1);
      break;
    }
    case "world": {
      c.circle(x + 5, y + 5, 5, col, false);
      c.line(x + 5, y, x + 5, y + 10, col, 1);
      c.line(x, y + 5, x + 10, y + 5, col, 1);
      break;
    }
    case "energy": {
      c.poly([[x + 6, y], [x + 2, y + 6], [x + 5, y + 6], [x + 4, y + 10], [x + 9, y + 4], [x + 6, y + 4]], col);
      break;
    }
    case "law": {
      c.fill(x + 1, y + 2, 5, 3, col);
      c.line(x + 6, y + 3, x + 10, y + 8, col, 2);
      c.fill(x + 1, y + 9, 9, 1, col);
      break;
    }
    case "media": {
      c.rect(x + 1, y + 1, 9, 9, col, 1);
      c.fill(x + 3, y + 3, 5, 1, col);
      c.line(x + 3, y + 5, x + 8, y + 5, col, 1);
      c.line(x + 3, y + 7, x + 8, y + 7, col, 1);
      break;
    }
    default: {
      c.circle(x + 5, y + 5, 3, col, true);
    }
  }
}

// ---------------------------------------------------------------- pictograms
function sceneDrone(c: Canvas, x: number, y: number, w: number, h: number): void {
  c.fill(x, y, w, h, SKY);
  c.rect(x, y, w, h, INKSOFT, 1);
  // buildings
  const ground = y + h - 8;
  c.fill(x + 8, ground - 62, 34, 62, INK);
  c.fill(x + 48, ground - 88, 30, 88, INK);
  c.fill(x + 84, ground - 48, 42, 48, INK);
  // windows
  const rnd = mulberry32(101);
  for (let i = 0; i < 26; i++) {
    const bx = x + 8 + Math.floor(rnd() * 112);
    const by = ground - 84 + Math.floor(rnd() * 76);
    c.fill(bx, by, 2, 2, PAPER);
  }
  // explosion over middle building
  const ex = x + 63;
  const ey = ground - 96;
  c.poly(
    [
      [ex, ey - 14], [ex + 4, ey - 4], [ex + 14, ey - 6], [ex + 6, ey + 2],
      [ex + 10, ey + 12], [ex, ey + 6], [ex - 10, ey + 12], [ex - 6, ey + 2],
      [ex - 14, ey - 6], [ex - 4, ey - 4],
    ],
    RED,
  );
  c.circle(ex, ey, 4, GOLD, true);
  // smoke
  c.circle(ex - 12, ey - 18, 7, GREY, true);
  c.circle(ex + 10, ey - 22, 9, GREY, true);
  c.circle(ex + 2, ey - 28, 6, GREY, true);
  // drone
  const dx = x + 96;
  const dy = y + 26;
  c.fill(dx - 10, dy - 3, 20, 6, INK);
  c.line(dx - 12, dy - 8, dx - 6, dy - 3, INK, 2);
  c.line(dx + 12, dy - 8, dx + 6, dy - 3, INK, 2);
  c.line(dx - 12, dy + 8, dx - 6, dy + 3, INK, 2);
  c.line(dx + 12, dy + 8, dx + 6, dy + 3, INK, 2);
  c.fill(dx - 16, dy - 10, 9, 2, INK);
  c.fill(dx + 7, dy - 10, 9, 2, INK);
  c.fill(dx - 16, dy + 8, 9, 2, INK);
  c.fill(dx + 7, dy + 8, 9, 2, INK);
  c.circle(dx, dy, 2, RED, true);
  // ground line
  c.fill(x, ground, w, 2, INK);
}

function sceneDiplomacy(c: Canvas, x: number, y: number, w: number, h: number): void {
  c.fill(x, y, w, h, CREAM);
  c.rect(x, y, w, h, INKSOFT, 1);
  // US flag on left pole
  const fx = x + 14;
  const fy = y + 16;
  c.line(fx, fy, fx, fy + 78, INK, 2);
  for (let s = 0; s < 7; s++) {
    c.fill(fx + 2, fy + s * 4, 46, 2, s % 2 === 0 ? RED : WHITE);
  }
  c.fill(fx + 2, fy, 19, 13, BLUE);
  for (let r = 0; r < 3; r++) {
    for (let q = 0; q < 4; q++) c.fill(fx + 4 + q * 4, fy + 2 + r * 4, 2, 2, WHITE);
  }
  // Russian flag on right pole
  const gx = x + 92;
  const gy = y + 16;
  c.line(gx, gy, gx, gy + 78, INK, 2);
  c.fill(gx - 46, gy, 46, 9, WHITE);
  c.fill(gx - 46, gy + 9, 46, 9, BLUE);
  c.fill(gx - 46, gy + 18, 46, 9, RED);
  c.rect(gx - 46, gy, 46, 27, INKSOFT, 1);
  // table with documents
  const ty = y + h - 52;
  c.fill(x + 22, ty, 96, 6, [120, 84, 50]);
  c.fill(x + 28, ty + 6, 5, 26, [120, 84, 50]);
  c.fill(x + 107, ty + 6, 5, 26, [120, 84, 50]);
  c.fill(x + 34, ty - 12, 26, 12, WHITE);
  c.rect(x + 34, ty - 12, 26, 12, INKSOFT, 1);
  c.line(x + 37, ty - 8, x + 57, ty - 8, INK, 1);
  c.line(x + 37, ty - 4, x + 57, ty - 4, INK, 1);
  c.fill(x + 80, ty - 12, 26, 12, WHITE);
  c.rect(x + 80, ty - 12, 26, 12, INKSOFT, 1);
  c.line(x + 83, ty - 8, x + 103, ty - 8, INK, 1);
  c.line(x + 83, ty - 4, x + 103, ty - 4, INK, 1);
  // handshake
  c.line(x + 44, ty - 22, x + 66, ty - 30, INK, 3);
  c.line(x + 96, ty - 22, x + 74, ty - 30, INK, 3);
  c.circle(x + 70, ty - 30, 4, RED, true);
}

function sceneEbola(c: Canvas, x: number, y: number, w: number, h: number): void {
  c.fill(x, y, w, h, ROSE);
  c.rect(x, y, w, h, INKSOFT, 1);
  const virus = (cx: number, cy: number, r: number, col: RGB): void => {
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5;
      c.line(
        Math.round(cx + Math.cos(a) * r),
        Math.round(cy + Math.sin(a) * r),
        Math.round(cx + Math.cos(a) * (r + 8)),
        Math.round(cy + Math.sin(a) * (r + 8)),
        col,
        2,
      );
      c.circle(Math.round(cx + Math.cos(a) * (r + 9)), Math.round(cy + Math.sin(a) * (r + 9)), 2, col, true);
    }
    c.circle(cx, cy, r, col, false);
    c.circle(cx - 6, cy - 4, 3, col, true);
    c.circle(cx + 7, cy + 3, 3, col, true);
    c.circle(cx + 1, cy - 8, 2, col, true);
  };
  virus(x + 70, y + 66, 24, INK);
  virus(x + 26, y + 128, 13, INKSOFT);
  virus(x + 114, y + 132, 13, INKSOFT);
  // red cross, top right
  c.fill(x + w - 26, y + 10, 6, 20, RED);
  c.fill(x + w - 33, y + 17, 20, 6, RED);
  // rising bar chart, bottom left
  const by = y + h - 10;
  c.fill(x + 10, by - 10, 8, 10, INK);
  c.fill(x + 22, by - 18, 8, 18, INK);
  c.fill(x + 34, by - 28, 8, 28, RED);
  c.line(x + 8, by, x + 46, by, INK, 1);
}

function sceneStorm(c: Canvas, x: number, y: number, w: number, h: number): void {
  c.fill(x, y, w, h, SLATE);
  c.rect(x, y, w, h, INKSOFT, 1);
  // storm clouds
  c.ellipse(x + 42, y + 26, 30, 13, INKSOFT, true);
  c.ellipse(x + 88, y + 20, 34, 15, [58, 62, 68], true);
  c.ellipse(x + 66, y + 38, 36, 12, INKSOFT, true);
  // lightning
  c.poly(
    [
      [x + 84, y + 44], [x + 66, y + 84], [x + 76, y + 84],
      [x + 68, y + 112], [x + 94, y + 66], [x + 82, y + 66],
    ],
    GOLD,
  );
  // rain
  for (let i = 0; i < 9; i++) {
    const rx = x + 12 + i * 13;
    const ry = y + 52 + (i % 3) * 8;
    c.line(rx, ry, rx - 5, ry + 12, BLUE, 1);
  }
  // house, half in flood water
  const hx = x + 16;
  const hy = y + h - 58;
  c.poly([[hx, hy], [hx + 20, hy - 16], [hx + 40, hy]], INK);
  c.fill(hx + 3, hy, 34, 26, [150, 110, 70]);
  c.fill(hx + 15, hy + 12, 10, 14, INK);
  c.fill(hx + 8, hy + 6, 7, 7, WHITE);
  // flood water
  const wy = y + h - 26;
  c.fill(x, wy, w, h - (wy - y), [52, 96, 158]);
  c.line(x + 6, wy + 6, x + 40, wy + 6, WHITE, 1);
  c.line(x + 20, wy + 6, x + 34, wy + 10, WHITE, 1);
  c.line(x + 60, wy + 12, x + 110, wy + 12, WHITE, 1);
  c.line(x + 80, wy + 12, x + 96, wy + 16, WHITE, 1);
  c.line(x + 10, wy + 18, x + 70, wy + 18, WHITE, 1);
  // power pole, leaning
  c.line(x + 112, y + 78, x + 124, y + h - 30, INK, 3);
  c.line(x + 104, y + 84, x + 130, y + 80, INK, 2);
  c.line(x + 104, y + 84, x + 96, y + 96, INK, 1);
}

// ---------------------------------------------------------------- content
interface Hero {
  tag: string;
  headline: string;
  standfirst: string;
  stat: string;
  scene: (c: Canvas, x: number, y: number, w: number, h: number) => void;
}

const HEROES: Hero[] = [
  {
    tag: "MIDDLE EAST — GULF CRISIS",
    headline: "TWO ITALIANS KILLED IN KUWAIT DRONE ATTACK",
    standfirst:
      "Drones hit a Kuwait air-defence post, killing two Italian technicians. Iran denies any role.",
    stat: "2 KILLED  •  2 WOUNDED  •  TEHRAN DENIES ROLE",
    scene: sceneDrone,
  },
  {
    tag: "WASHINGTON — UKRAINE",
    headline: "TRUMP URGES PUTIN TO END THE WAR",
    standfirst:
      "Trump says he told Putin to pull back in Europe; talks with NATO chief Rutte on Ukraine and Iran.",
    stat: "MAR-A-LAGO TALKS  •  ZELENSKY WARNS OF NEW STRIKE",
    scene: sceneDiplomacy,
  },
  {
    tag: "AFRICA — HEALTH EMERGENCY",
    headline: "CONGO EBOLA CASES PASS 12,000",
    standfirst:
      "DR Congo's outbreak passes 12,021 cases, with 5,904 dead, as fighting disrupts the aid response in the east.",
    stat: "12,021 CASES  •  5,904 DEAD  •  8 PROVINCES",
    scene: sceneEbola,
  },
  {
    tag: "UNITED STATES — WEATHER",
    headline: "THANKSGIVING STORM FLOODS THE NORTHEAST",
    standfirst:
      "A storm floods the Northeast on Thanksgiving; 800,000+ lose power as the Macy's parade is postponed.",
    stat: "800,000+ WITHOUT POWER  •  BLACK FRIDAY $12.9B",
    scene: sceneStorm,
  },
];

interface Brief {
  tag: string;
  text: string;
  icon: string;
}

const BRIEFS: Brief[] = [
  { tag: "GAZA", text: "Hamas weighs reply to Israel strikes", icon: "war" },
  { tag: "GAZA", text: "Strikes demolish 5 homes in Gaza City", icon: "war" },
  { tag: "GAZA", text: "Meningitis surges as Gaza clinics fail", icon: "health" },
  { tag: "KOREA", text: "N. Korea 'halts' military aid to Russia", icon: "war" },
  { tag: "KOREA", text: "Kim vows permanent nuclear buildup", icon: "war" },
  { tag: "EUROPE", text: "De Cos picked as next ECB president", icon: "econ" },
  { tag: "EUROPE", text: "EU budget row over Ukraine aid, US tax", icon: "econ" },
  { tag: "EUROPE", text: "24 EU states back 45B euro loan", icon: "econ" },
  { tag: "UKRAINE", text: "US approves $621.9M arms aid for Kyiv", icon: "war" },
  { tag: "WORLD", text: "UN: zero growth in sea trade in 2026", icon: "econ" },
  { tag: "BRITAIN", text: "UK contacts 100,000 veterans on readiness", icon: "pol" },
  { tag: "ASIA", text: "Bangkok refinery blast hurts at least 9", icon: "disaster" },
  { tag: "MIDEAST", text: "Iran: 2 tankers hit by mines off Oman", icon: "war" },
  { tag: "MIDEAST", text: "Blast beside vessel off Dubai coast", icon: "disaster" },
  { tag: "MIDEAST", text: "Saudis hit Houthi site after Aramco raid", icon: "war" },
  { tag: "MIDEAST", text: "Houthis target Saudi Red Sea ports", icon: "war" },
  { tag: "UKRAINE", text: "Ukrainian drones strike St Petersburg", icon: "war" },
  { tag: "UKRAINE", text: "Neptune missiles hit Russian Su-34 base", icon: "war" },
  { tag: "UKRAINE", text: "Kyiv claims 55,629 Russian troops lost", icon: "war" },
  { tag: "UKRAINE", text: "250 soldiers' remains swapped with Russia", icon: "war" },
  { tag: "MEDIA", text: "AFP hit by cyberattack, shuts service", icon: "tech" },
  { tag: "SPORT", text: "Gukesh-Sindarov Game 3 ends in draw", icon: "sport" },
  { tag: "ASIA", text: "Indonesia mine flood: 13 dead, 13 trapped", icon: "disaster" },
  { tag: "AFRICA", text: "Cairo fuel tanker crash kills 31", icon: "disaster" },
  { tag: "WORLD", text: "NZ coalition one seat short, 65-65 tie", icon: "pol" },
  { tag: "WORLD", text: "IAEA pushes for ceasefire bid", icon: "pol" },
  { tag: "USA", text: "US allies reject new tariff justification", icon: "econ" },
  { tag: "ISRAEL", text: "Knesset advances Oct 7 inquiry bill", icon: "law" },
  { tag: "EUROPE", text: "Depardieu ordered to stand trial", icon: "law" },
  { tag: "ASIA", text: "Taiwan candidate hit by AI fake image", icon: "tech" },
  { tag: "ASIA", text: "India opposition protests over vote rows", icon: "pol" },
  { tag: "EUROPE", text: "Spain holds general election", icon: "pol" },
  { tag: "EUROPE", text: "Tbilisi claims Russia plans annexations", icon: "war" },
  { tag: "ASIA", text: "Hong Kong marks fire anniversary: 168 dead", icon: "disaster" },
  { tag: "USA", text: "US Army fields first Dark Eagle battery", icon: "energy" },
  { tag: "CHINA", text: "China launches remote-sensing satellites", icon: "tech" },
  { tag: "ASIA", text: "Khan sister verdict deferred, 6th time", icon: "law" },
  { tag: "ISRAEL", text: "Protesters block roads to Ben Gurion", icon: "pol" },
  { tag: "EUROPE", text: "Sweden summons envoy over plot, airspace", icon: "pol" },
  { tag: "EUROPE", text: "Drone briefly enters Latvian airspace", icon: "war" },
  { tag: "EUROPE", text: "Germany boosts Syrian return bonuses", icon: "pol" },
  { tag: "MIDEAST", text: "Iraq shuts 2 Kurdistan border crossings", icon: "pol" },
  { tag: "MIDEAST", text: "Iraq jails 8 French IS recruits for life", icon: "law" },
];

const TIMELINE: Array<[string, string]> = [
  ["EARLY", "Thanksgiving storm floods the Northeast"],
  ["MORNING", "EU backs 45B euro loan for Ukraine"],
  ["AFTERNOON", "Congo Ebola cases pass 12,000"],
  ["EVENING", "Trump urges Putin to end the war"],
];

// dotted world map: ellipses (cx, cy, rx, ry) relative to map origin
const CONTINENTS: Array<[number, number, number, number]> = [
  [58, 16, 30, 11], // North America
  [100, 8, 8, 4], // Greenland
  [82, 38, 12, 12], // South America
  [176, 13, 11, 7], // Europe
  [182, 32, 15, 12], // Africa
  [238, 17, 34, 12], // Asia
  [252, 36, 12, 4], // SE Asia islands
  [272, 42, 12, 5], // Australia
];
// red markers for the day's hot spots (relative to map origin)
const HOTSPOTS: Array<[number, number]> = [
  [214, 22], // Kuwait / Gulf
  [180, 36], // Congo
  [192, 13], // Ukraine
  [72, 19], // US Northeast
  [204, 20], // Gaza
];

// ---------------------------------------------------------------- grain
function applyGrain(c: Canvas): void {
  const TILE = 128;
  const rnd = mulberry32(27112026);
  const tile = new Int8Array(TILE * TILE);
  for (let i = 0; i < tile.length; i++) tile[i] = Math.floor(rnd() * 15) - 7;
  for (let y = 0; y < c.h; y++) {
    const row = y % TILE;
    for (let x = 0; x < c.w; x++) {
      const n = tile[row * TILE + (x % TILE)];
      if (n === 0) continue;
      const i = (y * c.w + x) * 3;
      c.buf[i] = Math.max(0, Math.min(255, c.buf[i] + n));
      c.buf[i + 1] = Math.max(0, Math.min(255, c.buf[i + 1] + n));
      c.buf[i + 2] = Math.max(0, Math.min(255, c.buf[i + 2] + n));
    }
  }
}

// ---------------------------------------------------------------- build page
function build(): Canvas {
  const c = new Canvas(W, H, PAPER);

  // outer double border
  c.rect(6, 6, W - 12, H - 12, INK, 2);
  c.rect(12, 12, W - 24, H - 24, INK, 1);

  // ---- masthead
  drawTextCentered(c, "THE WORLD", 512, 26, 9, INK, true);
  c.fill(120, 100, 784, 1, INK);
  drawTextCentered(c, "FRIDAY, 27 NOVEMBER 2026", 512, 108, 2, RED, true);
  drawText(c, "VOL. I — No. 331", 30, 112, 1, INKSOFT);
  drawText(c, "WORLD EDITION", 1024 - 30 - textWidth("WORLD EDITION", 1), 112, 1, INKSOFT);
  drawTextCentered(c, "ONE DAY — EVERY STORY THAT MATTERED", 512, 128, 1, INK);
  c.fill(20, 142, W - 40, 3, INK);
  c.fill(20, 147, W - 40, 1, RED);

  // ---- hero panels: 2 x 2
  const panelW = 482;
  const panelH = 200;
  const xs = [20, 522];
  const ys = [156, 362];
  for (let i = 0; i < 4; i++) {
    const hero = HEROES[i];
    const px = xs[i % 2];
    const py = ys[Math.floor(i / 2)];
    c.fill(px, py, panelW, panelH, PAPER2);
    c.rect(px, py, panelW, panelH, INK, 2);
    // pictogram, left
    const sx = px + 10;
    const sy = py + 10;
    hero.scene(c, sx, sy, 140, panelH - 20);
    // text column, right
    const tx = px + 162;
    const tw = panelW - 174;
    drawText(c, hero.tag, tx, py + 12, 1, RED, true);
    c.fill(tx, py + 26, tw, 1, INK);
    const hl = wrapText(hero.headline, tw, 3);
    let hy = py + 34;
    for (const line of hl) {
      drawText(c, line, tx, hy, 3, INK, true);
      hy += 22;
    }
    const sf = wrapText(hero.standfirst, tw, 2);
    let sy2 = hy + 4;
    for (const line of sf) {
      drawText(c, line, tx, sy2, 2, INKSOFT);
      sy2 += 15;
    }
    // stat strip at panel bottom
    c.fill(tx, py + panelH - 24, tw, 1, INK);
    drawText(c, hero.stat, tx, py + panelH - 18, 1, BLUE, true);
  }

  // ---- briefs header
  drawText(c, "THE DAY IN BRIEF", 20, 576, 2, INK, true);
  drawText(c, "43 STORIES  •  6 CONTINENTS  •  ONE FRIDAY", 1024 - 20 - textWidth("43 STORIES  •  6 CONTINENTS  •  ONE FRIDAY", 1), 580, 1, INKSOFT);
  c.fill(20, 596, W - 40, 2, INK);

  // ---- briefs: 3 columns, 15 / 14 / 14
  const colX = [20, 356, 692];
  const colW = 312;
  const rowH = 21;
  const startY = 606;
  const counts = [15, 14, 14];
  let idx = 0;
  for (let col = 0; col < 3; col++) {
    for (let r = 0; r < counts[col]; r++) {
      const b = BRIEFS[idx++];
      const y = startY + r * rowH;
      if (r % 2 === 1) c.fill(colX[col] - 4, y - 2, colW + 8, rowH - 1, PAPER2);
      drawIcon(c, b.icon, colX[col], y + 2, b.tag === "GAZA" || b.tag === "UKRAINE" || b.tag === "MIDEAST" ? RED : BLUE);
      const tagX = colX[col] + 16;
      drawText(c, b.tag, tagX, y + 4, 1, RED, true);
      const textX = tagX + textWidth(b.tag, 1) + 8;
      let text = b.text;
      const maxW = colX[col] + colW - textX;
      while (text.length > 0 && textWidth(text, 1) > maxW) text = text.slice(0, -1);
      drawText(c, text, textX, y + 4, 1, INK);
      if (col < 2) c.fill(colX[col] + colW + 10, y - 2, 1, rowH - 1, GREY);
    }
  }

  // ---- bottom band
  c.fill(20, 922, W - 40, 2, INK);
  // dotted world map
  const mx = 24;
  const my = 940;
  drawText(c, "WHERE IT HAPPENED", mx, 928, 1, INKSOFT, true);
  const mrnd = mulberry32(777);
  for (const [cx, cy, rx, ry] of CONTINENTS) {
    for (let y = -ry; y <= ry; y += 3) {
      for (let x = -rx; x <= rx; x += 3) {
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) {
          const jx = Math.floor(mrnd() * 3) - 1;
          const jy = Math.floor(mrnd() * 3) - 1;
          c.fill(mx + cx + x + jx, my + cy + y + jy, 2, 2, INKSOFT);
        }
      }
    }
  }
  for (const [hx, hy] of HOTSPOTS) {
    c.fill(mx + hx - 2, my + hy - 2, 5, 5, RED);
    c.fill(mx + hx - 1, my + hy - 1, 3, 3, WHITE);
    c.fill(mx + hx, my + hy, 1, 1, RED);
  }
  // timeline
  const tlx = 360;
  drawText(c, "THE DAY, HOUR BY HOUR — UTC", tlx, 928, 1, INK, true);
  c.fill(tlx, 940, 644, 1, INK);
  let ty = 948;
  for (const [when, what] of TIMELINE) {
    drawText(c, when, tlx, ty, 1, RED, true);
    drawText(c, what, tlx + textWidth(when, 1) + 12, ty, 1, INK);
    ty += 11;
  }
  // footer
  c.fill(20, 1002, W - 40, 1, INK);
  drawTextCentered(c, "27 NOVEMBER 2026  •  THE WORLD IN ONE PAGE", 512, 1008, 1, INK, true);

  applyGrain(c);
  return c;
}

// ---------------------------------------------------------------- main
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outDir, { recursive: true });
  const page = build();
  const png = encodePNG(W, H, page.buf);
  writeFileSync(join(outDir, "entry.png"), png);
}

main();
