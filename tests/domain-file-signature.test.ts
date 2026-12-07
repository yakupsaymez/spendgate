import { describe, expect, it } from "vitest";
import { sniffUploadMime } from "../src/domain/file-signature";
import { demoJpeg, demoPdf, demoPng } from "./fixtures/files";

const bytes = (...b: number[]) => Uint8Array.from(b);
const text = (s: string) => new TextEncoder().encode(s);

describe("AC9.1/AC9.2 magic-byte sniffing (pure)", () => {
  it("recognises PDF, PNG and JPEG by their signatures only", () => {
    expect(sniffUploadMime(demoPdf("a"))).toBe("application/pdf");
    expect(sniffUploadMime(demoPng("a"))).toBe("image/png");
    expect(sniffUploadMime(demoJpeg("a"))).toBe("image/jpeg");
    expect(sniffUploadMime(text("%PDF-"))).toBe("application/pdf");
  });

  it("refuses empty, truncated and look-alike headers", () => {
    expect(sniffUploadMime(new Uint8Array(0))).toBeNull();
    expect(sniffUploadMime(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffUploadMime(text("%PDF"))).toBeNull();
    expect(sniffUploadMime(text(" %PDF-1.7"))).toBeNull();
    expect(sniffUploadMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a))).toBeNull();
    expect(sniffUploadMime(text("GIF89a"))).toBeNull();
    expect(sniffUploadMime(text("<html><script>alert(1)</script>"))).toBeNull();
  });
});
