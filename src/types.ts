import type { MapEncoding } from './core/map-bin';

export type FileStatus = 'queued' | 'processing' | 'ready' | 'error';

export interface ConversionMetadata {
  width: number;
  height: number;
  visibleColorCount: number;
  hasBlackBackground: boolean;
  encoding: MapEncoding;
  packedSize: number;
  rleSize: number;
  payloadSize: number;
  binSize: number;
  colors: string[];
}

export interface MapFileItem {
  id: string;
  file: File;
  previewUrl: string;
  outputName: string;
  status: FileStatus;
  metadata?: ConversionMetadata;
  bin?: Uint8Array;
  error?: string;
}

export interface ConvertRequest {
  id: string;
  file: File;
}

export type ConvertResponse =
  | {
      id: string;
      ok: true;
      bin: Uint8Array;
      metadata: ConversionMetadata;
    }
  | {
      id: string;
      ok: false;
      error: string;
    };
