import type { ByteRange } from '../../storage/media-storage.js';

export type RangeParseResult =
  | { readonly kind: 'none' } // no/ignored Range header: send the whole file (200)
  | { readonly kind: 'range'; readonly range: ByteRange } // 206
  | { readonly kind: 'unsatisfiable' }; // 416

/**
 * Parses a `Range` header against an object of `size` bytes (RFC 9110 §14).
 * Supports `bytes=a-b`, `bytes=a-` and `bytes=-n`. Multi-range requests are answered with the
 * full body, which RFC 9110 allows and which every media element handles.
 */
export function parseRange(header: string | undefined, size: number): RangeParseResult {
  if (!header) return { kind: 'none' };
  const match = /^bytes=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header.trim());
  if (!match) return { kind: 'none' }; // malformed or multi-range: ignore
  const [, startStr = '', endStr = ''] = match;
  if (startStr === '' && endStr === '') return { kind: 'none' };
  if (size === 0) return { kind: 'unsatisfiable' };

  let start: number;
  let end: number;
  if (startStr === '') {
    // Suffix range: the last N bytes.
    const suffix = Number(endStr);
    if (suffix === 0) return { kind: 'unsatisfiable' };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? size - 1 : Math.min(Number(endStr), size - 1);
    if (start >= size) return { kind: 'unsatisfiable' };
    if (end < start) return { kind: 'none' }; // invalid range: ignore the header
  }
  return { kind: 'range', range: { start, end } };
}
