import { useLayoutEffect, useRef } from 'react';
import type { CustomerButton, CustomerFace, PixelBlock } from '@cv/core';

export const deviceSymbols = {
  chair: 'M10 4a1.6 1.6 0 1 0 0-.01M9 8l2 6h6l3 6 2-1M10 10h6M7 10a6 6 0 1 0 8 7',
  stroller: 'M2 4h3l4 12h9l4-8H6m8 0V3a7 7 0 0 1 7 5M10 20a1.25 1.25 0 1 0 0-.01M18 20a1.25 1.25 0 1 0 0-.01',
  cane: 'M13 4a1.5 1.5 0 1 0 0-.01M7 12l3-4 4 1 2 4h3M12 9l-2 6-5 6m5-6 3 1 2 5m3-7 1 7',
} as const;

function Raster({ data }: { data: PixelBlock }) {
  const node = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = node.current!.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(data.width, data.height);
    const bytes = atob(data.rgba);
    for (let i = 0; i < bytes.length; i++) image.data[i] = bytes.charCodeAt(i);
    ctx.putImageData(image, 0, 0);
  }, [data.width, data.height, data.rgba]);
  return <canvas aria-hidden="true" width={data.width} height={data.height} ref={node} />;
}

type Symbol = CustomerButton['symbol'];
export function ButtonSymbol({ symbol }: { symbol: Symbol }) {
  if (symbol === 'stop') return <>STOP</>;
  const items = symbol === 'combo' ? (['chair','stroller'] as const) : [symbol];
  return <>{items.map(k => <svg key={k} aria-hidden="true" viewBox="0 0 24 24" className="symbol">
    <path d={deviceSymbols[k]} />
  </svg>)}</>;
}

function foreground(color: string) {
  const linear = (index: number) => {
    const v = parseInt(color.slice(index, index + 2), 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  };
  const luminance = .2126 * linear(1) + .7152 * linear(3) + .0722 * linear(5);
  return luminance > .22 ? '#102437' : '#ffffff';
}

export function DeviceFace({ face, symbol }: { face: CustomerFace; symbol: Symbol }) {
  return <span className="device-face" data-shape={face.shape} data-finish={face.finish} data-pattern={face.pattern}
    style={{ backgroundColor: face.color, color: foreground(face.color) }}>
    {face.image ? <Raster data={face.image} /> : <ButtonSymbol symbol={symbol} />}
  </span>;
}
