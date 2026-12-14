import type { VehicleLayout } from './vehicle-layout';

const embedded = import.meta.glob<string>('./vehicle/*.png', {
  eager: true, query: '?inline', import: 'default',
});

export async function loadRasterImages(layouts: readonly VehicleLayout[]) {
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(layouts.flatMap(layout => Object.values(layout.views)).map(async sheet => {
    const source = embedded['./vehicle/' + sheet.file];
    if (!source) throw new Error('Missing raster: ' + sheet.file);
    const image = new Image();
    image.src = source;
    await image.decode();
    if (image.naturalWidth !== sheet.width || image.naturalHeight !== sheet.height) {
      throw new Error('Unexpected raster size: ' + sheet.file);
    }
    images.set(sheet.file, image);
  }));
  return images;
}
