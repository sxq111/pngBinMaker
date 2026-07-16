import {
    _decorator,
    BufferAsset,
    Component,
    Sprite,
    SpriteFrame,
    Texture2D,
} from 'cc';

const { ccclass, property } = _decorator;

const HEADER_SIZE = 32;
const ENCODING_PACKED_4BIT = 0;
const ENCODING_RLE_VARINT = 1;

interface DecodedMap {
    width: number;
    height: number;
    palette: Uint8Array;
    indices: Uint8Array;
}

// 创建游戏对象时跳过 indices 中的 0；它固定表示纯黑背景。

@ccclass('MapBinPreview')
export class MapBinPreview extends Component {
    @property(BufferAsset)
    public mapBin: BufferAsset | null = null;

    @property(Sprite)
    public targetSprite: Sprite | null = null;

    @property
    public flipY = true;

    private runtimeTexture: Texture2D | null = null;
    private runtimeSpriteFrame: SpriteFrame | null = null;

    protected start(): void {
        if (!this.mapBin || !this.targetSprite) {
            throw new Error('请设置 mapBin 和 targetSprite。');
        }

        const map = decodeMapBin(this.mapBin.buffer());
        const rgba = indicesToRgba(map.indices, map.palette);
        const texture = new Texture2D();

        texture.reset({
            width: map.width,
            height: map.height,
            format: Texture2D.PixelFormat.RGBA8888,
            mipmapLevel: 1,
        });
        texture.setFilters(
            Texture2D.Filter.NEAREST,
            Texture2D.Filter.NEAREST,
        );
        texture.uploadData(rgba);

        const spriteFrame = new SpriteFrame();
        spriteFrame.texture = texture;
        spriteFrame.flipUVY = this.flipY;

        this.runtimeTexture = texture;
        this.runtimeSpriteFrame = spriteFrame;
        this.targetSprite.spriteFrame = spriteFrame;
    }

    protected onDestroy(): void {
        if (this.targetSprite?.spriteFrame === this.runtimeSpriteFrame) {
            this.targetSprite.spriteFrame = null;
        }
        this.runtimeSpriteFrame?.destroy();
        this.runtimeTexture?.destroy();
        this.runtimeSpriteFrame = null;
        this.runtimeTexture = null;
    }
}

export function decodeMapBin(buffer: ArrayBuffer): DecodedMap {
    const bytes = new Uint8Array(buffer);
    if (bytes.length < HEADER_SIZE || readAscii(bytes, 0, 4) !== 'TTMP') {
        throw new Error('无效的 TTMP BIN。');
    }

    const view = new DataView(buffer);
    const version = view.getUint8(4);
    const encoding = view.getUint8(5);
    const paletteCount = view.getUint8(7);
    const width = view.getUint16(8, true);
    const height = view.getUint16(10, true);
    const pixelCount = view.getUint32(12, true);
    const dataOffset = view.getUint32(16, true);
    const dataLength = view.getUint32(20, true);
    const expectedCrc = view.getUint32(24, true);

    if (version !== 1) throw new Error(`不支持的 TTMP 版本：${version}`);
    if (width < 1 || height < 1 || width > 1024 || height > 1024) {
        throw new Error(`地图尺寸无效：${width} × ${height}`);
    }
    if (pixelCount !== width * height) throw new Error('像素数量与宽高不一致。');
    if (paletteCount < 1 || paletteCount > 16) throw new Error('调色板数量无效。');
    if (dataOffset !== HEADER_SIZE + paletteCount * 4) {
        throw new Error('像素数据偏移无效。');
    }
    if (dataOffset + dataLength !== bytes.length) {
        throw new Error('像素数据长度无效。');
    }

    const palette = bytes.slice(HEADER_SIZE, dataOffset);
    const payload = bytes.subarray(dataOffset);
    if (crc32(payload) !== expectedCrc) throw new Error('像素数据 CRC32 校验失败。');

    let indices: Uint8Array;
    if (encoding === ENCODING_PACKED_4BIT) {
        indices = decodePacked4Bit(payload, pixelCount);
    } else if (encoding === ENCODING_RLE_VARINT) {
        indices = decodeRleVarint(payload, pixelCount);
    } else {
        throw new Error(`不支持的编码类型：${encoding}`);
    }

    for (const index of indices) {
        if (index >= paletteCount) throw new Error(`无效的调色板索引：${index}`);
    }

    return { width, height, palette, indices };
}

export function indicesToRgba(
    indices: Uint8Array,
    palette: Uint8Array,
): Uint8Array {
    const rgba = new Uint8Array(indices.length * 4);
    for (let pixel = 0; pixel < indices.length; pixel++) {
        const paletteOffset = indices[pixel] * 4;
        const rgbaOffset = pixel * 4;
        rgba[rgbaOffset] = palette[paletteOffset];
        rgba[rgbaOffset + 1] = palette[paletteOffset + 1];
        rgba[rgbaOffset + 2] = palette[paletteOffset + 2];
        rgba[rgbaOffset + 3] = palette[paletteOffset + 3];
    }
    return rgba;
}

function decodePacked4Bit(payload: Uint8Array, pixelCount: number): Uint8Array {
    if (payload.length !== Math.ceil(pixelCount / 2)) {
        throw new Error('Packed 4-bit 数据长度无效。');
    }
    const indices = new Uint8Array(pixelCount);
    for (let pixel = 0; pixel < pixelCount; pixel++) {
        const byte = payload[pixel >> 1];
        indices[pixel] = pixel % 2 === 0 ? byte >>> 4 : byte & 0x0f;
    }
    return indices;
}

function decodeRleVarint(payload: Uint8Array, pixelCount: number): Uint8Array {
    const indices = new Uint8Array(pixelCount);
    let inputOffset = 0;
    let outputOffset = 0;

    while (inputOffset < payload.length) {
        let token = 0;
        let multiplier = 1;
        let finished = false;

        for (let byteIndex = 0; byteIndex < 5; byteIndex++) {
            if (inputOffset >= payload.length) throw new Error('Varint 被截断。');
            const byte = payload[inputOffset++];
            token += (byte & 0x7f) * multiplier;
            if ((byte & 0x80) === 0) {
                finished = true;
                break;
            }
            multiplier *= 128;
        }
        if (!finished) throw new Error('Varint 长度超过 5 字节。');

        const color = token % 16;
        const count = Math.floor(token / 16) + 1;
        if (outputOffset + count > pixelCount) throw new Error('RLE 数据越界。');
        indices.fill(color, outputOffset, outputOffset + count);
        outputOffset += count;
    }

    if (outputOffset !== pixelCount) throw new Error('RLE 解码像素数量错误。');
    return indices;
}

function crc32(data: Uint8Array): number {
    let crc = 0xffffffff;
    for (const byte of data) {
        crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
    let value = '';
    for (let index = 0; index < length; index++) {
        value += String.fromCharCode(bytes[offset + index]);
    }
    return value;
}

const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let index = 0; index < table.length; index++) {
        let value = index;
        for (let bit = 0; bit < 8; bit++) {
            value = (value & 1) !== 0
                ? 0xedb88320 ^ (value >>> 1)
                : value >>> 1;
        }
        table[index] = value >>> 0;
    }
    return table;
})();
