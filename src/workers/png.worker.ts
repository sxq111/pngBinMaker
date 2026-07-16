/// <reference lib="webworker" />

import { buildMapBin } from '../core/map-bin';
import { decodePng } from '../core/png-reader';
import type { ConvertRequest, ConvertResponse } from '../types';

const worker = self as DedicatedWorkerGlobalScope;

worker.onmessage = async (event: MessageEvent<ConvertRequest>) => {
  const { id, file } = event.data;

  try {
    const pngBuffer = await file.arrayBuffer();
    const image = decodePng(pngBuffer);
    const result = buildMapBin(image.width, image.height, image.rgba);
    const response: ConvertResponse = {
      id,
      ok: true,
      bin: result.bin,
      metadata: {
        width: result.width,
        height: result.height,
        visibleColorCount: result.visibleColorCount,
        hasBlackBackground: result.hasBlackBackground,
        encoding: result.encoding,
        packedSize: result.packedSize,
        rleSize: result.rleSize,
        payloadSize: result.payloadSize,
        binSize: result.bin.length,
        colors: result.colors,
      },
    };

    worker.postMessage(response);
  } catch (error) {
    const response: ConvertResponse = {
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    worker.postMessage(response);
  }
};

export {};
