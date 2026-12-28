import { crc32, deflateSync } from "node:zlib";

/**
 * Small but valid invoice files for the demo seed, the live check samples, tests and E2E. Their
 * bytes depend only on the argument, so the same title is the same file (one SHA-256) and different
 * titles never collide.
 */

/** A one-page PDF (Helvetica, cross-reference offsets computed) printing `title`. */
export function demoPdf(title: string): Uint8Array<ArrayBuffer> {
  const text = title.replace(/[^A-Za-z0-9 .#_-]/g, "?");
  const content = `BT /F1 18 Tf 72 770 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
      "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) body += `${String(o).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

// 1×1 grey PNG; bytes after IEND are ignored by decoders, so a trailer makes each file unique.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** A renderable 1×1 PNG whose bytes carry `title` after the image end. */
export function demoPng(title: string): Uint8Array<ArrayBuffer> {
  const png = Uint8Array.from(Buffer.from(PNG_BASE64, "base64"));
  const tail = new TextEncoder().encode(title);
  const out = new Uint8Array(png.length + tail.length);
  out.set(png);
  out.set(tail, png.length);
  return out;
}

export type PrintedInvoice = {
  invoiceNo: string;
  /** YYYY-MM-DD */
  invoiceDate: string;
  netMinor: number;
  vatMinor: number;
  grossMinor: number;
};

// Copied from src/eval/synthetic-doc.ts, which the app must not import (AC17.8): 5×7 glyphs, one
// hex digit pair per row (bit 4 = leftmost column); only what invoicePng prints, and İ is new.
// biome-ignore format: compact glyph table
const GLYPHS: Record<string, string> = {
  "0": "0e11131519110e", "1": "040c040404040e", "2": "0e11010204081f", "3": "1f02040201110e",
  "4": "02060a121f0202", "5": "1f101e0101110e", "6": "0608101e11110e", "7": "1f010204080808",
  "8": "0e11110e11110e", "9": "0e11110f01020c", A: "0e1111111f1111", D: "1c12111111121c",
  E: "1f10101e10101f", F: "1f10101e101010", H: "1111111f111111", İ: "04000e0404040e",
  K: "11121418141211", L: "1010101010101f", M: "111b1515111111", N: "11111915131111",
  O: "0e11111111110e", P: "1e11111e101010", R: "1e11111e141211", S: "0f10100e01011e",
  T: "1f040404040404", U: "1111111111110e", V: "11111111110a04", " ": "00000000000000",
  ",": "000000000c0408", ".": "00000000000c0c",
};

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN = 120;
const VALUE_X = 540;
const TITLE_DOT = 12;
/** 35 px capitals: 14 px on the approver's page at 1440 px, where the picture is 0.4 of its size. */
const TEXT_DOT = 5;
const PAPER = 255;
const INK = 30;

/** 2060000 → "20.600,00" */
function amount(minor: number): string {
  const cents = minor % 100;
  const whole = String((minor - cents) / 100).replace(/\B(?=(?:\d{3})+$)/g, ".");
  return `${whole},${String(cents).padStart(2, "0")}`;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const [size, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, crc]);
}

/**
 * An A4 page (1240 × 1754, grey) that prints the invoice's own values: the live check's picture,
 * large enough to read fitted and to zoom into. It names no seller.
 */
export function invoicePng(x: PrintedInvoice): Uint8Array<ArrayBuffer> {
  // Each row of a PNG begins with its filter byte; 0 is "none".
  const stride = PAGE_W + 1;
  const rows = new Uint8Array(stride * PAGE_H).fill(PAPER);
  for (let y = 0; y < PAGE_H; y++) rows[y * stride] = 0;

  const print = (text: string, left: number, top: number, dot: number) => {
    [...text].forEach((c, col) => {
      const glyph = GLYPHS[c];
      if (glyph === undefined) throw new Error(`invoicePng: no glyph for "${c}"`);
      for (let i = 0; i < 7 * 5; i++) {
        const [gy, gx] = [Math.floor(i / 5), i % 5];
        const bits = Number.parseInt(glyph.slice(gy * 2, gy * 2 + 2), 16);
        if (((bits >> (4 - gx)) & 1) === 0) continue;
        const x0 = 1 + left + (col * 6 + gx) * dot;
        for (let y = top + gy * dot; y < top + (gy + 1) * dot; y++)
          rows.fill(INK, y * stride + x0, y * stride + x0 + dot);
      }
    });
  };

  print("FATURA", MARGIN, MARGIN, TITLE_DOT);
  const lines: [label: string, value: string, top: number][] = [
    ["FATURA NO", x.invoiceNo, 340],
    ["TARİH", x.invoiceDate.split("-").reverse().join("."), 430],
    ["NET", amount(x.netMinor), 640],
    ["KDV", amount(x.vatMinor), 730],
    ["TOPLAM", amount(x.grossMinor), 820],
  ];
  for (const [label, value, top] of lines) {
    print(label, MARGIN, top, TEXT_DOT);
    print(value, VALUE_X, top, TEXT_DOT);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(PAGE_W, 0);
  header.writeUInt32BE(PAGE_H, 4);
  header[8] = 8; // bits per pixel; the zeros after it: grey, deflate, no interlace
  return new Uint8Array(
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      pngChunk("IHDR", header),
      pngChunk("IDAT", deflateSync(rows)),
      pngChunk("IEND", new Uint8Array(0)),
    ]),
  );
}
