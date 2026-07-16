import { encode } from 'fast-png';
import { describe, expect, it } from 'vitest';

import { buildMapBin, parseMapBin } from './map-bin';
import { decodePng } from './png-reader';

describe('PNG reader integration', () => {
  it('decodes an 8-bit RGBA PNG into a valid map BIN', () => {
    const source = Uint8Array.from([
      255, 0, 80, 255,
      0, 0, 0, 255,
      40, 220, 255, 255,
      255, 0, 80, 255,
    ]);
    const png = encode({
      width: 2,
      height: 2,
      data: source,
      depth: 8,
      channels: 4,
    });

    const image = decodePng(png.slice().buffer);
    const built = buildMapBin(image.width, image.height, image.rgba);
    const parsed = parseMapBin(built.bin);

    expect(image.rgba).toEqual(source);
    expect(built.visibleColorCount).toBe(2);
    expect(built.hasBlackBackground).toBe(true);
    expect([...parsed.indices]).toEqual([1, 0, 2, 1]);
  });

  it('rejects PNG pixels with any transparency', () => {
    const png = encode({
      width: 1,
      height: 1,
      data: Uint8Array.from([0, 0, 0, 0]),
      depth: 8,
      channels: 4,
    });
    const image = decodePng(png.slice().buffer);

    expect(() => buildMapBin(image.width, image.height, image.rgba)).toThrow(
      /Alpha=0/,
    );
  });
});
