# TTMP BIN v1 格式

TTMP 是面向小型像素地图的二进制格式，宽高范围均为 `1..1024`。所有多字节整数均使用 Little Endian，像素按左上角原点、从左到右、从上到下排列。

## 文件布局

```text
固定文件头（32 bytes）
调色板（paletteCount × 4 bytes）
像素数据（Packed 4-bit 或 RLE Varint）
```

## 文件头

| Offset | 类型 | 字段 | 说明 |
|---:|---|---|---|
| 0 | `char[4]` | magic | ASCII `TTMP` |
| 4 | `uint8` | version | 当前为 `1` |
| 5 | `uint8` | encoding | `0`=Packed 4-bit，`1`=RLE Varint |
| 6 | `uint8` | flags | 位标志 |
| 7 | `uint8` | paletteCount | 包含纯黑背景项，范围 `1..16` |
| 8 | `uint16` | width | 地图宽度 |
| 10 | `uint16` | height | 地图高度 |
| 12 | `uint32` | pixelCount | 必须等于 `width × height` |
| 16 | `uint32` | dataOffset | 当前为 `32 + paletteCount × 4` |
| 20 | `uint32` | dataLength | 像素数据长度 |
| 24 | `uint32` | crc32 | 仅对像素数据计算的 CRC32 |
| 28 | `uint32` | reserved | v1 固定写入 `0` |

Flags：

```text
bit 0 = 1：坐标原点位于左上角
bit 1 = 1：原图实际包含纯黑背景像素
bit 2..7：保留
```

## 调色板

每项固定 4 字节：

```text
R uint8
G uint8
B uint8
A uint8
```

索引 `0` 固定为 `(0, 0, 0, 255)`，表示纯黑背景，不生成游戏物体。索引 `1..15` 为有效游戏颜色，Alpha 固定为 `255`。即使图片没有纯黑像素，索引 `0` 仍会保留，以保持运行时语义一致。输入图片中的所有像素都必须完全不透明，任何 `Alpha != 255` 的像素都会导致生成失败。

## Packed 4-bit

两个调色板索引存入一个字节：

```text
bits 7..4：第一个像素
bits 3..0：第二个像素
```

像素为奇数个时，最后一个字节的低 4 位写 `0`。数据长度必须为：

```text
ceil(pixelCount / 2)
```

## RLE Varint

每段连续颜色编码为一个 token：

```text
token = ((runLength - 1) × 16) + paletteIndex
```

token 再使用 unsigned LEB128 写入。解码：

```text
paletteIndex = token % 16
runLength = floor(token / 16) + 1
```

所有 runLength 的总和必须严格等于 `pixelCount`。

## 编码选择

生成器同时生成两种像素数据，只有当 RLE 数据严格更小时才选择 RLE；相同大小时选择解码更简单的 Packed 4-bit。

## 运行时校验顺序

1. 检查最小长度和 `TTMP` Magic。
2. 检查版本和 encoding。
3. 检查宽高、pixelCount 和 paletteCount。
4. 检查 dataOffset 与文件总长度。
5. 校验像素数据 CRC32。
6. 解码，并确认最终像素数量。
7. 确认每个索引小于 paletteCount。

## 跨平台要求

读取端只需要 ECMAScript 标准类型：

```text
ArrayBuffer
Uint8Array
DataView
```

不要使用 Node.js `Buffer`。同一套 TypeScript 解码逻辑可以用于 Cocos Web、微信小游戏和 JSB 原生构建。
