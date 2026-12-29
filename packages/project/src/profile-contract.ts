import { faceStyle, id, pixelBlock, type CustomerFace, type PixelBlock } from '@cv/core';
import { z } from 'zod';
import { exchangeSchema, type ResourceReference } from './exchange-contract';
import { digest } from './container';

export const iconSchema = pixelBlock.safeExtend({
  id, sha256: z.string().regex(/^[a-f0-9]{64}$/), version: z.literal('raw-rgba-1'),
});
export const templateCapability = 'device-template-v1';
export const templateRoles = ['button','switch','driver','indicator','obstruction','buzzer'] as const;
export type TemplateRole = typeof templateRoles[number];
export function templateAsset(role: TemplateRole) {
  return role === 'button' ? 'extension-device-faces-1' : role === 'buzzer' ? 'tone-1' : 'phrases';
}
export const matchesResource = (a: ResourceReference, b: ResourceReference) =>
  a.id === b.id && a.type === b.type && a.version === b.version && a.bytes === b.bytes && a.sha256 === b.sha256;

const deviceValues = z.strictObject({
  model: z.string().max(256), material: z.string().trim().min(1).max(1024),
  face: faceStyle.extend({ asset: id.nullable() }).refine(v => (v.pattern === 'custom') === !!v.asset).nullable(),
});
// Only the exact values, provenance and dependencies cross workspaces.
// Opening an existing order never resolves its template against the current catalog.
export const templateSchema = z.strictObject({
  catalog: z.literal('cv-workshop-t1'), code: id, role: z.enum(templateRoles),
  version: z.string().max(32).regex(/^\d+\.\d+\.\d+$/),
  required: z.array(id).min(2).max(64),
  resources: exchangeSchema.shape.assets.shape.references.min(1).max(16),
  values: deviceValues,
});
export type TemplatePin = z.infer<typeof templateSchema>;
export const profileSchema = deviceValues.extend({
  id, owner: id, note: z.string().max(1024), template: templateSchema.optional(),
});
export type IconData = z.infer<typeof iconSchema>;
export type Profile = z.infer<typeof profileSchema>;
export const profileCapability = 'device-faces-v1';

function decode(rgba: string) {
  const text = atob(rgba);
  const raw = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) raw[i] = text.charCodeAt(i);
  return raw;
}

async function iconDigest({ width, height, rgba }: PixelBlock) {
  const raw = decode(rgba);
  const bytes = new Uint8Array(raw.length + 4);
  new DataView(bytes.buffer).setUint16(0, width);
  new DataView(bytes.buffer).setUint16(2, height);
  bytes.set(raw, 4);
  return digest(bytes);
}

export async function makeIcon(width: number, height: number, pixels: Uint8Array): Promise<IconData> {
  if (width * height * 4 !== pixels.length || pixels.length > 256 ** 2 * 4) throw Error('图案尺寸无效');
  let content = '';
  for (let i = 0; i < pixels.length; i += 8192) content += String.fromCharCode(...pixels.subarray(i, i + 8192));
  const data = pixelBlock.parse({ width, height, rgba: btoa(content) });
  const sha256 = await iconDigest(data);
  return { id: 'px-' + sha256.slice(0,60), version: 'raw-rgba-1', sha256, ...data };
}

export async function verifyIcons(rows: IconData[] | undefined) {
  if (!rows) return;
  for (const row of rows) if (row.sha256 !== await iconDigest(row) || row.id !== 'px-' + row.sha256.slice(0,60))
    throw Error('自定义图案校验失败 · ' + row.id);
}

export function publicFace(face: Profile['face'], icons: IconData[] | undefined): CustomerFace | undefined {
  if (!face) return;
  const { shape, color, finish, pattern, asset } = face;
  if (!asset) return { shape, color, finish, pattern };
  const image = icons?.find(i => i.id === asset);
  if (!image) throw Error('缺失图案 · ' + asset);
  return { shape, color, finish, pattern, image: { width: image.width, height: image.height, rgba: image.rgba } };
}
