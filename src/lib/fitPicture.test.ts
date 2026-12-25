import { describe, expect, it } from "vitest";
import { isLargePicture, jpegTurn } from "./fitPicture";

/** The start of a JPEG with an EXIF block that says how it is turned. */
function jpeg(turn: number, little: boolean): Uint8Array {
  const view = new DataView(new ArrayBuffer(60));
  view.setUint16(0, 0xffd8);
  // A block to skip first.
  view.setUint16(2, 0xffe0);
  view.setUint16(4, 6);
  view.setUint16(10, 0xffe1);
  view.setUint16(12, 40);
  view.setUint32(14, 0x45786966);
  const start = 20;
  view.setUint16(start, little ? 0x4949 : 0x4d4d);
  view.setUint16(start + 2, 42, little);
  view.setUint32(start + 4, 8, little);
  view.setUint16(start + 8, 1, little);
  view.setUint16(start + 10, 0x0112, little);
  view.setUint16(start + 12, 3, little);
  view.setUint32(start + 14, 1, little);
  view.setUint16(start + 18, turn, little);
  return new Uint8Array(view.buffer);
}

describe("fitting pictures", () => {
  it("reads how a photo is turned, in either byte order", () => {
    expect([jpegTurn(jpeg(6, true)), jpegTurn(jpeg(3, false)), jpegTurn(jpeg(1, true))]).toEqual([6, 3, 1]);
  });

  it("takes anything without that note as upright", () => {
    expect(jpegTurn(new Uint8Array([]))).toBe(1);
    expect(jpegTurn(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(1);
    expect(jpegTurn(jpeg(6, true).slice(0, 30))).toBe(1);
  });

  it("knows which pictures are large", () => {
    expect(isLargePicture(4032, 3024, 900_000)).toBe(true);
    expect(isLargePicture(1600, 1200, 5_000_000)).toBe(true);
    expect(isLargePicture(1600, 1200, 400_000)).toBe(false);
  });
});
