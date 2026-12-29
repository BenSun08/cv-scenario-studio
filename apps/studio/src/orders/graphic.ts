import { makeIcon } from '@cv/project';

// Inspect the declared size before decoding. Only a bounded RGBA surface
// survives this import, without metadata, URLs or the original PNG container.
export async function readGraphic(file: File) {
  if (file.size > 2 * 1024 * 1024 || file.size < 33) throw Error('仅支持不超过 2 MiB 的 PNG');
  const bytes = await file.slice(0,33).arrayBuffer();
  const view = new DataView(bytes);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) throw Error('不是有效的 PNG');
  const w = view.getUint32(16), h = view.getUint32(20);
  if (!w || !h || Math.max(w,h) > 2048) throw Error('PNG 长宽需要在 1–2048 像素内');
  const image = await createImageBitmap(new Blob([file], { type: 'image/png' }), { imageOrientation: 'none' });
  try {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 256 / Math.max(w,h));
    const width = canvas.width = Math.max(1, Math.round(w * ratio));
    const height = canvas.height = Math.max(1, Math.round(h * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('当前设备不能解码 PNG');
    ctx.drawImage(image, 0, 0, width, height);
    return makeIcon(width, height, new Uint8Array(ctx.getImageData(0,0,width,height).data));
  } finally { image.close(); }
}
