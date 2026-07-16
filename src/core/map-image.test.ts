import { describe, expect, it } from 'vitest';

import { analyzeMapImage } from './map-image';
import { buildMapBin, parseMapBin } from './map-bin';

describe('map image analysis', () => {
  it('restores RGBA pixels and counts background and game colors', () => {
    const rgba = Uint8Array.from([
      0, 0, 0, 255,
      255, 0, 80, 255,
      40, 220, 255, 255,
      255, 0, 80, 255,
    ]);
    const built = buildMapBin(2, 2, rgba);
    const parsed = parseMapBin(built.bin);
    const analysis = analyzeMapImage(parsed);

    expect(analysis.rgba).toEqual(new Uint8ClampedArray(rgba));
    expect(analysis.backgroundPixelCount).toBe(1);
    expect(analysis.gamePixelCount).toBe(3);
    expect(analysis.palette.map((entry) => entry.pixelCount)).toEqual([1, 2, 1]);
    expect(analysis.palette.map((entry) => entry.hex)).toEqual([
      '#000000',
      '#FF0050',
      '#28DCFF',
    ]);
  });
});
