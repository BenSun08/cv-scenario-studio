import type { VehicleLayout } from './vehicle-layout';

const embedded = import.meta.glob<string>('./vehicle/*.png', {
  eager: true, query: '?inline', import: 'default',
});

export async function loadRasterImages(layouts: readonly VehicleLayout[]) {
  const images = new Map<string, HTMLImageElement>();
  const sheets = layouts.flatMap((layout, i) => Object.entries(layout.views).map(([view, sheet]) =>
    ({ sheet, path: `[RASTER] layouts[${i}].views.${view} (${sheet.file})` })));
  await Promise.all(sheets.map(async ({ sheet, path }) => {
    const source = embedded['./vehicle/' + sheet.file];
    if (!source) throw new Error(path + ' 缺少图像');
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
    } catch {
      throw new Error(path + ' 图像无法解码');
    }
    if (image.naturalWidth !== sheet.width || image.naturalHeight !== sheet.height) {
      throw new Error(path + ' 图像尺寸不匹配');
    }
    images.set(sheet.file, image);
  }));
  return images;
}
