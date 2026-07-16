import { convertIndexedToRgb, decode } from 'fast-png';

import { MapBinError } from './map-bin';

export interface DecodedRgbaImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export function decodePng(bytes: ArrayBuffer): DecodedRgbaImage {
  let decoded: ReturnType<typeof decode>;

  try {
    decoded = decode(bytes, { checkCrc: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new MapBinError(`PNG 解析失败：${message}`);
  }

  if (decoded.depth === 16) {
    throw new MapBinError('暂不支持 16-bit PNG，请导出为常用的 8-bit PNG。');
  }

  if (!decoded.palette && decoded.depth !== 8) {
    throw new MapBinError(
      `暂不支持 ${decoded.depth}-bit 非索引 PNG，请导出为 8-bit RGB/RGBA 或索引 PNG。`,
    );
  }

  let channels = decoded.channels;
  let source: Uint8Array;

  if (decoded.palette) {
    source = convertIndexedToRgb(decoded);
    channels = decoded.palette[0]?.length ?? 0;
  } else if (decoded.data instanceof Uint8Array) {
    source = decoded.data;
  } else {
    source = new Uint8Array(decoded.data);
  }

  if (channels < 1 || channels > 4) {
    throw new MapBinError(`PNG 通道数量不受支持：${channels}。`);
  }

  const pixelCount = decoded.width * decoded.height;
  const rgba = new Uint8Array(pixelCount * 4);

  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const sourceOffset = pixel * channels;
    const targetOffset = pixel * 4;

    if (channels === 1) {
      const grey = source[sourceOffset];
      rgba[targetOffset] = grey;
      rgba[targetOffset + 1] = grey;
      rgba[targetOffset + 2] = grey;
      rgba[targetOffset + 3] = isTransparentGrey(decoded.transparency, grey)
        ? 0
        : 255;
    } else if (channels === 2) {
      const grey = source[sourceOffset];
      rgba[targetOffset] = grey;
      rgba[targetOffset + 1] = grey;
      rgba[targetOffset + 2] = grey;
      rgba[targetOffset + 3] = source[sourceOffset + 1];
    } else {
      const red = source[sourceOffset];
      const green = source[sourceOffset + 1];
      const blue = source[sourceOffset + 2];
      rgba[targetOffset] = red;
      rgba[targetOffset + 1] = green;
      rgba[targetOffset + 2] = blue;
      rgba[targetOffset + 3] =
        channels === 4
          ? source[sourceOffset + 3]
          : isTransparentRgb(decoded.transparency, red, green, blue)
            ? 0
            : 255;
    }
  }

  return {
    width: decoded.width,
    height: decoded.height,
    rgba,
  };
}

function isTransparentGrey(
  transparency: Uint16Array | undefined,
  grey: number,
): boolean {
  return transparency?.length === 1 && transparency[0] === grey;
}

function isTransparentRgb(
  transparency: Uint16Array | undefined,
  red: number,
  green: number,
  blue: number,
): boolean {
  return (
    transparency?.length === 3 &&
    transparency[0] === red &&
    transparency[1] === green &&
    transparency[2] === blue
  );
}
