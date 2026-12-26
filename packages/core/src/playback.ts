import { z } from 'zod';
import { parseOrder } from './order';

// Only a double-quoted, percent-encoded metadata value carries order data.
// A literal quote, closing tag, entity or newline cannot become HTML.
export function parsePayload(value: string | null) {
  if (!value || value.length > 3_000_000) throw new Error('Invalid order payload');
  const text = decodeURIComponent(value);
  const order = parseOrder(JSON.parse(text));
  if (JSON.stringify(order) !== text) throw new Error('Unexpected order fields');
  return order;
}

export const challengeSchema = z.strictObject({
  type: z.literal('cv-load-v1'), id: z.uuid(), session: z.uuid(), digest: z.string().regex(/^[a-f0-9]{64}$/),
});
export const readySchema = z.strictObject({
  ...challengeSchema.shape, type: z.literal('cv-ready-v1'), order: z.string().max(3_000_000),
  interactive: z.literal(true), isolated: z.literal(true),
});
export type Ready = z.infer<typeof readySchema>;
