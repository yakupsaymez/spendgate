import { crc32, deflateSync } from "node:zlib";
import type { Extraction } from "../contracts/documents";

// Slice 17 developer tool, outside the application: renders an invoice we produced ourselves (its
// XML-mapped or hand-labelled fields) as a one-page PDF ("dijital PDF") or a noisy PNG
// ("tarama-fotoğraf", synthetic-degraded). No timestamps, no Math.random: the same input and
// seed always give the same bytes. Text is ASCII, so Turkish letters are transliterated; the
// report states this bias.

// biome-ignore format: compact transliteration table
const TR_ASCII: Record<string, string> = {
  ç: "c", Ç: "C", ğ: "g", Ğ: "G", ı: "i", İ: "I", ö: "o", Ö: "O", ş: "s", Ş: "S", ü: "u", Ü: "U",
};
const toAscii = (s: string) =>
  [...s].map((c) => TR_ASCII[c] ?? (c >= " " && c <= "~" ? c : "?")).join("");

const money = (minor: number) => {
  const cents = minor % 100;
  return `${(minor - cents) / 100},${String(cents).padStart(2, "0")}`;
};
const quantity = (milli: number) => {
  const frac = milli % 1000;
  const whole = (milli - frac) / 1000;
  return frac === 0
    ? String(whole)
    : `${whole},${String(frac).padStart(3, "0").replace(/0+$/, "")}`;
};

/** The printed invoice as text lines (what a reader of the page sees). */
export function invoiceText(x: Extraction, supplierName?: string | null): string[] {
  const head = [
    "FATURA",
    ...(supplierName ? [`Satici: ${supplierName}`] : []),
    `Satici VKN/TCKN: ${x.supplierTaxId}`,
    `Fatura No: ${x.invoiceNo}`,
    `Tarih: ${x.invoiceDate}`,
    `Para birimi: ${x.currency}`,
    "",
    "# Aciklama | Miktar | Birim fiyat | Iskonto | KDV % | Net | KDV | Tevkifat",
  ];
  const lines = x.lines.map(
    (l, i) =>
      `${i + 1} ${l.description} | ${quantity(l.quantityMilli)} | ${money(l.unitPriceMinor)} | ` +
      `${money(l.discountMinor)} | ${l.vatRate} | ${money(l.netMinor)} | ${money(l.vatMinor)} | ` +
      `${l.withholdingTenths}/10`,
  );
  const totals = [
    "",
    `Belge iskontosu: ${money(x.documentDiscountMinor)}`,
    `Mal/hizmet net: ${money(x.netMinor)}`,
    `KDV: ${money(x.vatMinor)}`,
    `Vergiler dahil toplam: ${money(x.grossMinor)}`,
    `Tevkif edilen KDV: ${money(x.withheldVatMinor)}`,
    `Odenecek tutar: ${money(x.payableMinor)}`,
  ];
  return [...head, ...lines, ...totals].map(toAscii);
}

const pdfString = (s: string) => `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`;

/** A minimal single-page PDF 1.4 with Helvetica text; byte offsets computed for the xref. */
export function renderPdf(text: readonly string[]): Uint8Array {
  const stream = [
    "BT /F1 9 Tf 12 TL 40 800 Td",
    ...text.map((t) => `${pdfString(t)} Tj T*`),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

// 5×7 bitmap glyphs, one hex digit pair per row (bit 4 = leftmost column). Lower case is drawn
// upper case; anything else falls back to "?".
// biome-ignore format: compact glyph table
const GLYPHS: Record<string, string> = {
  "0": "0e11131519110e", "1": "040c040404040e", "2": "0e11010204081f", "3": "1f02040201110e",
  "4": "02060a121f0202", "5": "1f101e0101110e", "6": "0608101e11110e", "7": "1f010204080808",
  "8": "0e11110e11110e", "9": "0e11110f01020c", A: "0e1111111f1111", B: "1e11111e11111e",
  C: "0e11101010110e", D: "1c12111111121c", E: "1f10101e10101f", F: "1f10101e101010",
  G: "0e11101711110f", H: "1111111f111111", I: "0e04040404040e", J: "0702020202120c",
  K: "11121418141211", L: "1010101010101f", M: "111b1515111111", N: "11111915131111",
  O: "0e11111111110e", P: "1e11111e101010", Q: "0e11111115120d", R: "1e11111e141211",
  S: "0f10100e01011e", T: "1f040404040404", U: "1111111111110e", V: "11111111110a04",
  W: "1111111515150a", X: "11110a040a1111", Y: "1111110a040404", Z: "1f01020408101f",
  " ": "00000000000000", ",": "000000000c0408", ".": "00000000000c0c", ":": "000c0c000c0c00",
  "/": "00010204081000", "-": "0000001f000000", "%": "18190204081303", "#": "0a0a1f0a1f0a0a",
  "(": "02040808080402", ")": "08040202020408", "|": "04040404040404", "?": "0e110102040004",
};
const glyphRows = (c: string): number[] => {
  const hex = GLYPHS[c.toUpperCase()] ?? GLYPHS["?"] ?? "";
  return Array.from({ length: 7 }, (_, r) => Number.parseInt(hex.slice(r * 2, r * 2 + 2), 16));
};

const SCALE = 2;
const CELL_W = 6 * SCALE;
const CELL_H = 10 * SCALE;
const MARGIN = 16;

/** Deterministic noise source (32-bit LCG); the seed comes from the manifest. */
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state;
  };
}

function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

/** Grey-scale PNG of the text with salt-and-pepper noise and a per-row skew ("scanned"). */
export function renderDegradedPng(text: readonly string[], seed: number): Uint8Array {
  const cols = Math.max(...text.map((t) => t.length), 1);
  const width = MARGIN * 2 + cols * CELL_W + text.length;
  const height = MARGIN * 2 + text.length * CELL_H;
  const pixels = new Uint8Array(width * height).fill(245);
  text.forEach((line, row) => {
    const skew = row; // one pixel per line: a slightly rotated page
    [...line].forEach((c, col) => {
      glyphRows(c).forEach((bits, gy) => {
        for (let gx = 0; gx < 5; gx++) {
          if (((bits >> (4 - gx)) & 1) === 0) continue;
          for (let dy = 0; dy < SCALE; dy++) {
            for (let dx = 0; dx < SCALE; dx++) {
              const x = MARGIN + skew + col * CELL_W + gx * SCALE + dx;
              const y = MARGIN + row * CELL_H + gy * SCALE + dy;
              pixels[y * width + x] = 30;
            }
          }
        }
      });
    });
  });
  const next = lcg(seed);
  for (let i = 0; i < pixels.length; i++) {
    const r = next() % 100;
    if (r === 0) pixels[i] = 20;
    else if (r === 1) pixels[i] = 250;
  }
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 0, 0, 0, 0], 8); // 8-bit grey, no interlace
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const png = Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ]);
  return new Uint8Array(png);
}
