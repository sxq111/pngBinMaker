# PNG BIN Maker

纯浏览器像素地图编译器。将一个或多个 PNG 转换为带调色板的 TTMP BIN，并下载为 ZIP。图片只在浏览器本地内存中处理，不会上传到服务器。

## 功能

- 支持单选、多选和拖拽 PNG。
- 支持最大 `1024 × 1024` 的地图。
- 纯黑色作为背景，不生成游戏物体；支持最多 15 种完全不透明的游戏颜色。
- 自动比较 Packed 4-bit 与 RLE Varint，写入体积更小的一种。
- 文件头记录 Magic、版本、编码、尺寸、调色板、数据长度和 CRC32。
- 批量生成 BIN，并在浏览器内打包为 ZIP 下载。
- 支持重新上传单个 TTMP BIN，校验并展示文件信息、调色板、像素统计和图像预览。
- Web Worker 执行 PNG 解析和编码，避免批量转换阻塞界面。
- Cocos 读取端仅使用 `ArrayBuffer`、`Uint8Array` 和 `DataView`。

## 本地开发

```bash
npm install
npm run dev
```

运行测试和生产构建：

```bash
npm test
npm run build
```

## GitHub Pages

工作流位于 `.github/workflows/deploy-pages.yml`。Pull Request 合并进 `main` 后会产生一次 `main` push，自动执行：

```text
npm ci → npm test → npm run build → deploy-pages
```

仓库首次部署前，在 GitHub 仓库中打开：

```text
Settings → Pages → Build and deployment → Source → GitHub Actions
```

如果 `Configure Pages` 步骤出现 `Get Pages site failed` 或 `Not Found`，说明上面的 Source 尚未启用。完成一次设置后，重新运行失败的工作流即可。不要给 `configure-pages` 直接设置 `enablement: true`，该选项需要额外的高权限 PAT，默认 `GITHUB_TOKEN` 无法用于首次启用。

Vite 使用相对资源路径，既支持项目 Pages 地址，也支持自定义域名。

## 文件格式

完整格式见 [docs/BIN_FORMAT.md](docs/BIN_FORMAT.md)。Cocos Creator 3.8.x 的读取和纹理示例见 [examples/cocos/MapBinPreview.ts](examples/cocos/MapBinPreview.ts)。

## 输入约束

- 允许 8-bit RGB、RGBA、灰度 PNG，以及 1/2/4/8-bit 索引 PNG。
- 暂不接受 16-bit PNG，请先导出为常用的 8-bit PNG。
- 所有像素的 Alpha 必须为 `255`，完全透明和半透明像素都会被拒绝。
- 不透明纯黑色统一使用调色板索引 `0`，不计入 15 种游戏颜色。

## 技术栈

- React、TypeScript、Vite
- `fast-png`：直接解析 PNG 字节，不经 Canvas 重采样
- `fflate`：在浏览器内存中生成 ZIP
- Vitest：BIN 编解码往返和边界测试
