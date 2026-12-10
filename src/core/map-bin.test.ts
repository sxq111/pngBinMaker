import { describe, expect, it } from 'vitest';

import {
  buildMapBin,
  MapEncoding,
  parseMapBin,
} from './map-bin';

function rgbaFromColors(colors: number[][]): Uint8Array {
  return Uint8Array.from(colors.flat());
}

describe('map BIN codec', () => {
  it('round trips a continuous map with RLE Varint', () => {
    const pixelCount = 1024 * 1024;
    const rgba = new Uint8Array(pixelCount * 4);
    for (let i = 0; i < pixelCount; i++) {
      rgba.set([24, 220, 255, 255], i * 4);
    }

    const built = buildMapBin(1024, 1024, rgba);
    const parsed = parseMapBin(built.bin);

    expect(built.encoding).toBe(MapEncoding.RleVarint);
    expect(built.rleSize).toBeLessThan(built.packedSize);
    expect(parsed.width).toBe(1024);
    expect(parsed.height).toBe(1024);
    expect(parsed.indices).toEqual(built.indices);
  });

  it('selects packed 4-bit for alternating pixels', () => {
    const colors: number[][] = [];
    for (let i = 0; i < 64; i++) {
      colors.push(i % 2 === 0 ? [255, 0, 90, 255] : [0, 255, 190, 255]);
    }

    const built = buildMapBin(8, 8, rgbaFromColors(colors));
    const parsed = parseMapBin(built.bin);

    expect(built.encoding).toBe(MapEncoding.Packed4Bit);
    expect(built.packedSize).toBe(32);
    expect(parsed.indices).toEqual(built.indices);
  });

  it('stores opaque black as background index zero', () => {
    const rgba = rgbaFromColors([
      [0, 0, 0, 255],
      [255, 0, 80, 255],
    ]);
    const built = buildMapBin(2, 1, rgba);
    const parsed = parseMapBin(built.bin);

    expect(built.visibleColorCount).toBe(1);
    expect(built.hasBlackBackground).toBe(true);
    expect([...parsed.indices]).toEqual([0, 1]);
    expect([...parsed.palette.slice(0, 4)]).toEqual([0, 0, 0, 255]);
  });

  it('rejects fully transparent and semi-transparent pixels', () => {
    expect(() =>
      buildMapBin(1, 1, rgbaFromColors([[0, 0, 0, 0]])),
    ).toThrow(/Alpha=0/);
    expect(() =>
      buildMapBin(1, 1, rgbaFromColors([[1, 2, 3, 128]])),
    ).toThrow(/Alpha=128/);
  });

  it('supports up to fifteen visible colors plus opaque black background', () => {
    const visibleColors = Array.from({ length: 15 }, (_, value) => [
      value + 1,
      value + 20,
      value + 40,
      255,
    ]);
    const palette16 = [[0, 0, 0, 255], ...visibleColors];

    // Packed 4-bit round trip (16 distinct pixels -> 8 bytes packed vs 16 bytes RLE)
    const packedBuilt = buildMapBin(16, 1, rgbaFromColors(palette16));
    const packedParsed = parseMapBin(packedBuilt.bin);
    expect(packedBuilt.encoding).toBe(MapEncoding.Packed4Bit);
    expect(packedBuilt.visibleColorCount).toBe(15);
    expect(packedBuilt.hasBlackBackground).toBe(true);
    expect(packedBuilt.palette.length).toBe(16 * 4);
    expect([...packedParsed.indices]).toEqual(
      Array.from({ length: 16 }, (_, index) => index),
    );

    // RLE Varint round trip (each of 16 colors repeated 4 times -> 16 bytes RLE vs 32 bytes packed)
    const repeatedColors = palette16.flatMap((color) => [
      color,
      color,
      color,
      color,
    ]);
    const rleBuilt = buildMapBin(16, 4, rgbaFromColors(repeatedColors));
    const rleParsed = parseMapBin(rleBuilt.bin);
    expect(rleBuilt.encoding).toBe(MapEncoding.RleVarint);
    expect(rleBuilt.visibleColorCount).toBe(15);
    expect(rleParsed.indices).toEqual(rleBuilt.indices);
  });

  it('rejects more than fifteen visible colors', () => {
    const colors = Array.from({ length: 16 }, (_, value) => [
      value + 1,
      value + 20,
      value + 40,
      255,
    ]);
    expect(() => buildMapBin(16, 1, rgbaFromColors(colors))).toThrow(
      /超过 15 种/,
    );
  });

  it('rejects dimensions larger than 1024', () => {
    expect(() => buildMapBin(1025, 1, new Uint8Array(1025 * 4))).toThrow(
      /不能超过 1024 × 1024/,
    );
  });

  it('detects corrupted payload data', () => {
    const built = buildMapBin(
      2,
      1,
      rgbaFromColors([
        [255, 0, 0, 255],
        [255, 0, 0, 255],
      ]),
    );
    built.bin[built.bin.length - 1] ^= 0xff;
    expect(() => parseMapBin(built.bin)).toThrow(/CRC32/);
  });
});
