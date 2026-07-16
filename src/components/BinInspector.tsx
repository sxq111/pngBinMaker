import {
  AlertCircle,
  Binary,
  Check,
  FileUp,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';

import { analyzeMapImage, type MapImageAnalysis } from '../core/map-image';
import {
  MapEncoding,
  MapFlags,
  parseMapBin,
  type ParsedMapBin,
} from '../core/map-bin';

interface InspectedBin {
  fileName: string;
  fileSize: number;
  map: ParsedMapBin;
  analysis: MapImageAnalysis;
}

export function BinInspector() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<InspectedBin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);

  const inspectFile = async (file: File) => {
    setIsReading(true);
    setError(null);

    try {
      const buffer = await file.arrayBuffer();
      const map = parseMapBin(buffer);
      setResult({
        fileName: file.name,
        fileSize: file.size,
        map,
        analysis: analyzeMapImage(map),
      });
    } catch (cause) {
      setResult(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsReading(false);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void inspectFile(file);
    event.target.value = '';
  };

  const clear = () => {
    setResult(null);
    setError(null);
  };

  return (
    <section className="inspector-section" aria-labelledby="bin-inspector-heading">
      <div className="inspector-heading">
        <div>
          <span className="section-index">03</span>
          <div>
            <h2 id="bin-inspector-heading">BIN 检查器</h2>
            <p>读取 TTMP 文件头、调色板与像素内容</p>
          </div>
        </div>

        <div className="inspector-actions">
          {(result || error) && (
            <button className="icon-button" onClick={clear} title="清除检查结果">
              <X size={17} aria-hidden="true" />
              <span className="button-label">清除</span>
            </button>
          )}
          <input
            ref={inputRef}
            className="visually-hidden"
            type="file"
            accept=".bin,application/octet-stream"
            onChange={handleChange}
          />
          <button
            className="secondary-button inspector-upload-button"
            onClick={() => inputRef.current?.click()}
            disabled={isReading}
          >
            <FileUp size={18} aria-hidden="true" />
            {isReading ? '读取中' : result ? '更换 BIN' : '选择 BIN'}
          </button>
        </div>
      </div>

      {error ? (
        <div className="inspector-error" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <strong>无法读取该 BIN</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : result ? (
        <InspectorResult result={result} />
      ) : (
        <div className="inspector-empty">
          <Binary size={30} aria-hidden="true" />
          <p>选择一个由本工具生成的 .bin 文件</p>
        </div>
      )}
    </section>
  );
}

function InspectorResult({ result }: { result: InspectedBin }) {
  const { map, analysis } = result;
  const encoding =
    map.encoding === MapEncoding.RleVarint ? 'RLE VARINT' : 'PACKED 4-BIT';
  const hasBlackBackground =
    (map.flags & MapFlags.HasBlackBackground) !== 0;

  return (
    <div className="inspector-result">
      <div className="bin-preview-panel">
        <div className="panel-label">
          <ImageIcon size={15} aria-hidden="true" />
          图像预览
        </div>
        <MapCanvas
          width={map.width}
          height={map.height}
          rgba={analysis.rgba}
        />
        <span className="preview-dimensions">
          {map.width} × {map.height} PX
        </span>
      </div>

      <div className="bin-information">
        <div className="inspected-file-heading">
          <div>
            <Binary size={20} aria-hidden="true" />
            <h3 title={result.fileName}>{result.fileName}</h3>
          </div>
          <span className="valid-bin-badge">
            <Check size={13} aria-hidden="true" />
            CRC VALID
          </span>
        </div>

        <div className="inspector-metrics">
          <InspectorMetric label="Magic" value="TTMP" />
          <InspectorMetric label="版本" value={`v${map.version}`} />
          <InspectorMetric label="编码" value={encoding} accent />
          <InspectorMetric label="尺寸" value={`${map.width} × ${map.height}`} />
          <InspectorMetric label="文件大小" value={formatBytes(result.fileSize)} />
          <InspectorMetric label="数据区" value={formatBytes(map.payloadSize)} />
          <InspectorMetric label="游戏颜色" value={String(analysis.palette.length - 1)} />
          <InspectorMetric
            label="坐标原点"
            value={(map.flags & MapFlags.OriginTopLeft) !== 0 ? '左上角' : '未标记'}
          />
          <InspectorMetric
            label="背景像素"
            value={formatNumber(analysis.backgroundPixelCount)}
          />
          <InspectorMetric
            label="游戏像素"
            value={formatNumber(analysis.gamePixelCount)}
            accent
          />
          <InspectorMetric label="CRC32" value={formatCrc(map.crc32)} />
          <InspectorMetric
            label="纯黑背景标记"
            value={hasBlackBackground ? 'YES' : 'NO'}
          />
        </div>

        <div className="inspector-palette-section">
          <div className="palette-heading">
            <span>调色板</span>
            <strong>{analysis.palette.length} ENTRIES</strong>
          </div>
          <div className="inspector-palette-list">
            {analysis.palette.map((entry) => (
              <div className="inspector-palette-row" key={entry.index}>
                <span
                  className="inspector-swatch"
                  style={{
                    backgroundColor: `rgba(${entry.red}, ${entry.green}, ${entry.blue}, ${entry.alpha / 255})`,
                  }}
                />
                <strong>#{entry.index}</strong>
                <code>{entry.hex}</code>
                <span>{entry.isBackground ? '背景' : '游戏颜色'}</span>
                <b>{formatNumber(entry.pixelCount)} px</b>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MapCanvas({
  width,
  height,
  rgba,
}: {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    const imageData = context.createImageData(width, height);
    imageData.data.set(rgba);
    context.putImageData(imageData, 0, 0);
  }, [height, rgba, width]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label={`BIN 地图预览，${width} × ${height}`}
    />
  );
}

function InspectorMetric({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className={`inspector-metric${accent ? ' accent' : ''}`}>
      <span>{label}</span>
      <strong title={value}>{value}</strong>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value);
}

function formatCrc(value: number): string {
  return `0x${value.toString(16).padStart(8, '0').toUpperCase()}`;
}
