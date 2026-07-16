import {
  AlertCircle,
  Archive,
  Check,
  FileImage,
  Info,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { zipSync } from 'fflate';

import { BinInspector } from './components/BinInspector';
import { makeUniqueFileName, toBinFileName } from './core/file-names';
import { MapEncoding } from './core/map-bin';
import type { ConvertResponse, MapFileItem } from './types';

function App() {
  const [items, setItems] = useState<MapFileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const previewUrlsRef = useRef(new Set<string>());

  useEffect(() => {
    const worker = new Worker(new URL('./workers/png.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<ConvertResponse>) => {
      const response = event.data;
      setItems((current) =>
        current.map((item) => {
          if (item.id !== response.id) return item;
          if (response.ok) {
            return {
              ...item,
              status: 'ready',
              bin: response.bin,
              metadata: response.metadata,
              error: undefined,
            };
          }
          return {
            ...item,
            status: 'error',
            error: response.error,
          };
        }),
      );
    };

    worker.onerror = () => {
      setItems((current) =>
        current.map((item) =>
          item.status === 'processing'
            ? {
                ...item,
                status: 'error',
                error: '转换线程异常终止，请删除文件后重新添加。',
              }
            : item,
        ),
      );
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
      previewUrlsRef.current.clear();
    };
  }, []);

  const summary = useMemo(() => {
    let ready = 0;
    let processing = 0;
    let failed = 0;
    let totalBinSize = 0;

    for (const item of items) {
      if (item.status === 'ready') {
        ready++;
        totalBinSize += item.bin?.length ?? 0;
      } else if (item.status === 'processing' || item.status === 'queued') {
        processing++;
      } else if (item.status === 'error') {
        failed++;
      }
    }

    return { ready, processing, failed, totalBinSize };
  }, [items]);

  const addFiles = (fileList: FileList | File[]) => {
    setNotice(null);
    const files = Array.from(fileList);
    const pngFiles = files.filter(
      (file) => file.type === 'image/png' || file.name.toLowerCase().endsWith('.png'),
    );

    if (pngFiles.length !== files.length) {
      setNotice('已忽略非 PNG 文件。');
    }
    if (pngFiles.length === 0) return;

    const newItems = pngFiles.map<MapFileItem>((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      return {
        id: crypto.randomUUID(),
        file,
        previewUrl,
        outputName: toBinFileName(file.name),
        status: 'processing',
      };
    });

    setItems((current) => [...current, ...newItems]);
    for (const item of newItems) {
      workerRef.current?.postMessage({ id: item.id, file: item.file });
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    addFiles(event.dataTransfer.files);
  };

  const removeItem = (id: string) => {
    setItems((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed) {
        URL.revokeObjectURL(removed.previewUrl);
        previewUrlsRef.current.delete(removed.previewUrl);
      }
      return current.filter((item) => item.id !== id);
    });
  };

  const clearAll = () => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
      previewUrlsRef.current.delete(item.previewUrl);
    }
    setItems([]);
    setNotice(null);
  };

  const downloadZip = () => {
    const entries: Record<string, Uint8Array> = {};
    const usedNames = new Set<string>();

    for (const item of items) {
      if (item.status !== 'ready' || !item.bin) continue;
      const name = makeUniqueFileName(item.outputName, usedNames);
      entries[name] = item.bin;
    }

    if (Object.keys(entries).length === 0) return;

    const zip = zipSync(entries, { level: 6 });
    const blob = new Blob([zip.slice().buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pixel-maps-${formatDate(new Date())}.zip`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <h1>PNG BIN Maker</h1>
            <p>Pixel map compiler</p>
          </div>
        </div>

        <div className="runtime-badge">
          <ShieldCheck size={16} aria-hidden="true" />
          本地处理
        </div>
      </header>

      <main>
        <section className="toolbar" aria-label="文件操作">
          <div className="toolbar-copy">
            <span className="section-index">01</span>
            <div>
              <h2>地图源文件</h2>
              <p>最大 1024 × 1024，纯黑为背景，最多 10 种游戏颜色</p>
            </div>
          </div>

          <div className="toolbar-actions">
            {items.length > 0 && (
              <button className="icon-button" onClick={clearAll} title="清空全部文件">
                <Trash2 size={18} aria-hidden="true" />
                <span className="button-label">清空</span>
              </button>
            )}
            <button
              className="primary-button"
              onClick={downloadZip}
              disabled={summary.ready === 0}
            >
              <Archive size={18} aria-hidden="true" />
              下载 ZIP
              {summary.ready > 0 && <span className="button-count">{summary.ready}</span>}
            </button>
          </div>
        </section>

        <section className="workspace">
          <div
            className={`drop-zone${isDragging ? ' is-dragging' : ''}`}
            onDragEnter={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                setIsDragging(false);
              }
            }}
            onDrop={handleDrop}
          >
            <input
              ref={inputRef}
              className="visually-hidden"
              type="file"
              accept="image/png,.png"
              multiple
              onChange={handleInputChange}
            />
            <div className="drop-icon" aria-hidden="true">
              <Upload size={25} />
            </div>
            <div className="drop-copy">
              <strong>拖入 PNG 地图</strong>
              <span>支持单选和多选</span>
            </div>
            <button className="secondary-button" onClick={() => inputRef.current?.click()}>
              <Plus size={18} aria-hidden="true" />
              选择文件
            </button>
          </div>

          {notice && (
            <div className="notice" role="status">
              <Info size={16} aria-hidden="true" />
              {notice}
              <button onClick={() => setNotice(null)} title="关闭提示" aria-label="关闭提示">
                <X size={15} />
              </button>
            </div>
          )}

          <div className="summary-strip" aria-label="转换统计">
            <SummaryCell label="文件" value={String(items.length)} />
            <SummaryCell label="已完成" value={String(summary.ready)} tone="success" />
            <SummaryCell label="处理中" value={String(summary.processing)} tone="active" />
            <SummaryCell label="失败" value={String(summary.failed)} tone="danger" />
            <SummaryCell label="BIN 合计" value={formatBytes(summary.totalBinSize)} />
          </div>

          <section className="file-section" aria-labelledby="file-list-heading">
            <div className="list-heading">
              <div>
                <span className="section-index">02</span>
                <h2 id="file-list-heading">转换队列</h2>
              </div>
              <span>{items.length} FILES</span>
            </div>

            {items.length === 0 ? (
              <div className="empty-state">
                <FileImage size={28} aria-hidden="true" />
                <p>尚未添加地图文件</p>
              </div>
            ) : (
              <div className="file-list">
                {items.map((item) => (
                  <FileRow key={item.id} item={item} onRemove={removeItem} />
                ))}
              </div>
            )}
          </section>

          <BinInspector />
        </section>
      </main>

      <footer>
        <span>TTMP v1</span>
        <span>PACKED 4-BIT / RLE VARINT</span>
        <span>RGBA8888</span>
      </footer>
    </div>
  );
}

function SummaryCell({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: 'default' | 'success' | 'active' | 'danger';
}) {
  return (
    <div className={`summary-cell tone-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function FileRow({
  item,
  onRemove,
}: {
  item: MapFileItem;
  onRemove: (id: string) => void;
}) {
  const metadata = item.metadata;

  return (
    <article className={`file-row status-${item.status}`}>
      <div className="map-preview">
        <img src={item.previewUrl} alt={`${item.file.name} 预览`} />
      </div>

      <div className="file-identity">
        <div className="file-name-line">
          <h3 title={item.file.name}>{item.file.name}</h3>
          <StatusBadge status={item.status} />
        </div>
        <span>{formatBytes(item.file.size)} PNG</span>
        {item.error && (
          <p className="error-message">
            <AlertCircle size={14} aria-hidden="true" />
            {item.error}
          </p>
        )}
      </div>

      <div className="file-metrics">
        <Metric
          label="尺寸"
          value={metadata ? `${metadata.width} × ${metadata.height}` : '—'}
        />
        <Metric
          label="颜色"
          value={metadata ? String(metadata.visibleColorCount) : '—'}
        />
        <Metric
          label="4-bit"
          value={metadata ? formatBytes(metadata.packedSize) : '—'}
        />
        <Metric
          label="RLE"
          value={metadata ? formatBytes(metadata.rleSize) : '—'}
        />
        <Metric
          label="结果"
          value={metadata ? formatBytes(metadata.binSize) : '—'}
          accent
        />
      </div>

      <div className="encoding-panel">
        <span className="encoding-label">编码</span>
        <strong>
          {metadata
            ? metadata.encoding === MapEncoding.RleVarint
              ? 'RLE VARINT'
              : 'PACKED 4-BIT'
            : 'PENDING'}
        </strong>
        {metadata && (
          <div className="palette" aria-label="地图调色板">
            {metadata.colors.map((color) => (
              <span key={color} style={{ backgroundColor: color }} title={color} />
            ))}
            {metadata.hasBlackBackground && (
              <span className="black-background-swatch" title="纯黑背景（不生成物体）" />
            )}
          </div>
        )}
      </div>

      <button
        className="remove-button"
        onClick={() => onRemove(item.id)}
        title={`移除 ${item.file.name}`}
        aria-label={`移除 ${item.file.name}`}
      >
        <X size={18} />
      </button>
    </article>
  );
}

function StatusBadge({ status }: { status: MapFileItem['status'] }) {
  if (status === 'ready') {
    return (
      <span className="status-badge ready">
        <Check size={13} aria-hidden="true" />
        就绪
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="status-badge error">
        <AlertCircle size={13} aria-hidden="true" />
        错误
      </span>
    );
  }
  return (
    <span className="status-badge processing">
      <LoaderCircle size={13} aria-hidden="true" />
      转换中
    </span>
  );
}

function Metric({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className={`metric${accent ? ' accent' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

export default App;
