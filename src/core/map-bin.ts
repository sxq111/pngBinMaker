export const MAP_BIN_MAGIC = 'TTMP';
export const MAP_BIN_VERSION = 1;
export const MAP_BIN_HEADER_SIZE = 32;
export const MAX_MAP_SIZE = 1024;
export const MAX_VISIBLE_COLORS = 10;

export enum MapEncoding {
  Packed4Bit = 0,
  RleVarint = 1,
}

export const MapFlags = {
  OriginTopLeft: 1 << 0,
  HasBlackBackground: 1 << 1,
} as const;

export interface BuildMapBinResult {
  bin: Uint8Array;
  width: number;
  height: number;
  encoding: MapEncoding;
  palette: Uint8Array;
  indices: Uint8Array;
  visibleColorCount: number;
  hasBlackBackground: boolean;
  packedSize: number;
  rleSize: number;
  payloadSize: number;
  crc32: number;
  colors: string[];
}

export interface ParsedMapBin {
  version: number;
  encoding: MapEncoding;
  flags: number;
  width: number;
  height: number;
  palette: Uint8Array;
  indices: Uint8Array;
  payloadSize: number;
  crc32: number;
}

export class MapBinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapBinError';
  }
}

export function buildMapBin(
  width: number,
  height: number,
  rgba: Uint8Array,
): BuildMapBinResult {
  validateDimensions(width, height);

  const pixelCount = width * height;
  if (rgba.length !== pixelCount * 4) {
    throw new MapBinError(
      `RGBA 数据长度错误：需要 ${pixelCount * 4} 字节，实际为 ${rgba.length} 字节。`,
    );
  }

  const paletteColors: number[][] = [[0, 0, 0, 255]];
  const colorToIndex = new Map<string, number>();
  const indices = new Uint8Array(pixelCount);
  let hasBlackBackground = false;

  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const offset = pixel * 4;
    const red = rgba[offset];
    const green = rgba[offset + 1];
    const blue = rgba[offset + 2];
    const alpha = rgba[offset + 3];

    if (alpha !== 255) {
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      throw new MapBinError(
        `检测到带透明度的像素 (${x}, ${y})，Alpha=${alpha}。地图仅支持 Alpha=255 的完全不透明像素。`,
      );
    }

    if (red === 0 && green === 0 && blue === 0) {
      hasBlackBackground = true;
      indices[pixel] = 0;
      continue;
    }

    const key = `${red},${green},${blue}`;
    let paletteIndex = colorToIndex.get(key);

    if (paletteIndex === undefined) {
      const visibleColorCount = paletteColors.length;
      if (visibleColorCount > MAX_VISIBLE_COLORS) {
        throw new MapBinError(
          `有效颜色超过 ${MAX_VISIBLE_COLORS} 种，第 ${MAX_VISIBLE_COLORS + 1} 种颜色是 ${toHex(red, green, blue)}。`,
        );
      }

      paletteIndex = paletteColors.length;
      paletteColors.push([red, green, blue, 255]);
      colorToIndex.set(key, paletteIndex);
    }

    indices[pixel] = paletteIndex;
  }

  const palette = new Uint8Array(paletteColors.flat());
  const packedPayload = encodePacked4Bit(indices);
  const rlePayload = encodeRleVarint(indices);
  const useRle = rlePayload.length < packedPayload.length;
  const encoding = useRle ? MapEncoding.RleVarint : MapEncoding.Packed4Bit;
  const payload = useRle ? rlePayload : packedPayload;
  const dataOffset = MAP_BIN_HEADER_SIZE + palette.length;
  const checksum = crc32(payload);
  const flags =
    MapFlags.OriginTopLeft |
    (hasBlackBackground ? MapFlags.HasBlackBackground : 0);
  const bin = new Uint8Array(dataOffset + payload.length);
  const view = new DataView(bin.buffer);

  writeAscii(bin, 0, MAP_BIN_MAGIC);
  view.setUint8(4, MAP_BIN_VERSION);
  view.setUint8(5, encoding);
  view.setUint8(6, flags);
  view.setUint8(7, paletteColors.length);
  view.setUint16(8, width, true);
  view.setUint16(10, height, true);
  view.setUint32(12, pixelCount, true);
  view.setUint32(16, dataOffset, true);
  view.setUint32(20, payload.length, true);
  view.setUint32(24, checksum, true);
  view.setUint32(28, 0, true);
  bin.set(palette, MAP_BIN_HEADER_SIZE);
  bin.set(payload, dataOffset);

  return {
    bin,
    width,
    height,
    encoding,
    palette,
    indices,
    visibleColorCount: paletteColors.length - 1,
    hasBlackBackground,
    packedSize: packedPayload.length,
    rleSize: rlePayload.length,
    payloadSize: payload.length,
    crc32: checksum,
    colors: paletteColors.slice(1).map(([r, g, b]) => toHex(r, g, b)),
  };
}

export function parseMapBin(buffer: ArrayBuffer | Uint8Array): ParsedMapBin {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < MAP_BIN_HEADER_SIZE) {
    throw new MapBinError('BIN 文件小于固定文件头长度。');
  }

  if (readAscii(bytes, 0, 4) !== MAP_BIN_MAGIC) {
    throw new MapBinError('BIN Magic 不正确，不是 TTMP 地图文件。');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(4);
  if (version !== MAP_BIN_VERSION) {
    throw new MapBinError(`不支持的 BIN 版本：${version}。`);
  }

  const encoding = view.getUint8(5);
  if (
    encoding !== MapEncoding.Packed4Bit &&
    encoding !== MapEncoding.RleVarint
  ) {
    throw new MapBinError(`不支持的编码类型：${encoding}。`);
  }

  const flags = view.getUint8(6);
  const paletteCount = view.getUint8(7);
  const width = view.getUint16(8, true);
  const height = view.getUint16(10, true);
  const pixelCount = view.getUint32(12, true);
  const dataOffset = view.getUint32(16, true);
  const payloadSize = view.getUint32(20, true);
  const expectedCrc = view.getUint32(24, true);

  validateDimensions(width, height);
  if (pixelCount !== width * height) {
    throw new MapBinError('文件头中的像素数量与宽高不一致。');
  }
  if (paletteCount < 1 || paletteCount > 16) {
    throw new MapBinError(`调色板数量超出范围：${paletteCount}。`);
  }

  const expectedDataOffset = MAP_BIN_HEADER_SIZE + paletteCount * 4;
  if (dataOffset !== expectedDataOffset) {
    throw new MapBinError('像素数据偏移与调色板长度不一致。');
  }
  if (dataOffset + payloadSize !== bytes.length) {
    throw new MapBinError('像素数据长度与 BIN 文件长度不一致。');
  }

  const palette = bytes.slice(MAP_BIN_HEADER_SIZE, dataOffset);
  const payload = bytes.subarray(dataOffset);
  if (crc32(payload) !== expectedCrc) {
    throw new MapBinError('像素数据 CRC32 校验失败。');
  }

  const indices =
    encoding === MapEncoding.Packed4Bit
      ? decodePacked4Bit(payload, pixelCount)
      : decodeRleVarint(payload, pixelCount);

  for (const index of indices) {
    if (index >= paletteCount) {
      throw new MapBinError(`像素引用了不存在的调色板索引：${index}。`);
    }
  }

  return {
    version,
    encoding,
    flags,
    width,
    height,
    palette,
    indices,
    payloadSize,
    crc32: expectedCrc,
  };
}

export function encodePacked4Bit(indices: Uint8Array): Uint8Array {
  const output = new Uint8Array(Math.ceil(indices.length / 2));

  for (let i = 0; i < indices.length; i++) {
    const value = indices[i];
    if (value > 15) {
      throw new MapBinError(`4-bit 索引不能超过 15，实际为 ${value}。`);
    }

    if (i % 2 === 0) {
      output[i >> 1] = value << 4;
    } else {
      output[i >> 1] |= value;
    }
  }

  return output;
}

export function decodePacked4Bit(
  payload: Uint8Array,
  pixelCount: number,
): Uint8Array {
  if (payload.length !== Math.ceil(pixelCount / 2)) {
    throw new MapBinError('4-bit 数据长度不正确。');
  }

  const output = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const byte = payload[i >> 1];
    output[i] = i % 2 === 0 ? byte >>> 4 : byte & 0x0f;
  }
  return output;
}

export function encodeRleVarint(indices: Uint8Array): Uint8Array {
  if (indices.length === 0) return new Uint8Array();

  const output: number[] = [];
  let runColor = indices[0];
  let runLength = 1;

  for (let i = 1; i <= indices.length; i++) {
    const color = indices[i];
    if (i < indices.length && color === runColor) {
      runLength++;
      continue;
    }

    const token = (runLength - 1) * 16 + runColor;
    writeUnsignedLeb128(output, token);
    runColor = color;
    runLength = 1;
  }

  return Uint8Array.from(output);
}

export function decodeRleVarint(
  payload: Uint8Array,
  pixelCount: number,
): Uint8Array {
  const output = new Uint8Array(pixelCount);
  let inputOffset = 0;
  let outputOffset = 0;

  while (inputOffset < payload.length) {
    const decoded = readUnsignedLeb128(payload, inputOffset);
    inputOffset = decoded.nextOffset;

    const color = decoded.value % 16;
    const count = Math.floor(decoded.value / 16) + 1;
    if (outputOffset + count > pixelCount) {
      throw new MapBinError('RLE 解码结果超过地图像素数量。');
    }

    output.fill(color, outputOffset, outputOffset + count);
    outputOffset += count;
  }

  if (outputOffset !== pixelCount) {
    throw new MapBinError(
      `RLE 解码像素数量错误：需要 ${pixelCount}，实际为 ${outputOffset}。`,
    );
  }

  return output;
}

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validateDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new MapBinError('地图宽高必须是整数。');
  }
  if (width < 1 || height < 1) {
    throw new MapBinError('地图宽高必须大于 0。');
  }
  if (width > MAX_MAP_SIZE || height > MAX_MAP_SIZE) {
    throw new MapBinError(
      `地图不能超过 ${MAX_MAP_SIZE} × ${MAX_MAP_SIZE}，实际为 ${width} × ${height}。`,
    );
  }
}

function writeUnsignedLeb128(output: number[], input: number): void {
  let value = input;
  do {
    let byte = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) byte |= 0x80;
    output.push(byte);
  } while (value > 0);
}

function readUnsignedLeb128(
  input: Uint8Array,
  offset: number,
): { value: number; nextOffset: number } {
  let value = 0;
  let multiplier = 1;
  let currentOffset = offset;

  for (let byteIndex = 0; byteIndex < 5; byteIndex++) {
    if (currentOffset >= input.length) {
      throw new MapBinError('Varint 数据被意外截断。');
    }

    const byte = input[currentOffset++];
    value += (byte & 0x7f) * multiplier;
    if ((byte & 0x80) === 0) {
      return { value, nextOffset: currentOffset };
    }
    multiplier *= 128;
  }

  throw new MapBinError('Varint 超过允许的 5 字节长度。');
}

function writeAscii(target: Uint8Array, offset: number, value: string): void {
  for (let i = 0; i < value.length; i++) {
    target[offset + i] = value.charCodeAt(i);
  }
}

function readAscii(
  source: Uint8Array,
  offset: number,
  length: number,
): string {
  let value = '';
  for (let i = 0; i < length; i++) {
    value += String.fromCharCode(source[offset + i]);
  }
  return value;
}

function toHex(red: number, green: number, blue: number): string {
  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();
