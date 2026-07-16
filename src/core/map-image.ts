import type { ParsedMapBin } from './map-bin';

export interface PaletteUsage {
  index: number;
  red: number;
  green: number;
  blue: number;
  alpha: number;
  hex: string;
  pixelCount: number;
  isBackground: boolean;
}

export interface MapImageAnalysis {
  rgba: Uint8ClampedArray;
  palette: PaletteUsage[];
  backgroundPixelCount: number;
  gamePixelCount: number;
}

export function analyzeMapImage(map: ParsedMapBin): MapImageAnalysis {
  const paletteCount = map.palette.length / 4;
  const counts = new Uint32Array(paletteCount);
  const rgba = new Uint8ClampedArray(map.indices.length * 4);

  for (let pixel = 0; pixel < map.indices.length; pixel++) {
    const paletteIndex = map.indices[pixel];
    const paletteOffset = paletteIndex * 4;
    const rgbaOffset = pixel * 4;
    counts[paletteIndex]++;
    rgba[rgbaOffset] = map.palette[paletteOffset];
    rgba[rgbaOffset + 1] = map.palette[paletteOffset + 1];
    rgba[rgbaOffset + 2] = map.palette[paletteOffset + 2];
    rgba[rgbaOffset + 3] = map.palette[paletteOffset + 3];
  }

  const palette: PaletteUsage[] = [];
  for (let index = 0; index < paletteCount; index++) {
    const offset = index * 4;
    const red = map.palette[offset];
    const green = map.palette[offset + 1];
    const blue = map.palette[offset + 2];
    const alpha = map.palette[offset + 3];
    palette.push({
      index,
      red,
      green,
      blue,
      alpha,
      hex: toHex(red, green, blue),
      pixelCount: counts[index],
      isBackground: index === 0,
    });
  }

  const backgroundPixelCount = counts[0] ?? 0;
  return {
    rgba,
    palette,
    backgroundPixelCount,
    gamePixelCount: map.indices.length - backgroundPixelCount,
  };
}

function toHex(red: number, green: number, blue: number): string {
  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}
