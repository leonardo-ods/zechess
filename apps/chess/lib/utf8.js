/**
 * Fast, chunked UTF-8 ArrayBuffer decoder (QuickJS & Node compatible, 0 deps).
 *
 * Avoids ~20k single-character string concatenations when loading puzzle JSON
 * assets in QuickJS by batching ASCII runs into fixed-size chunks passed to
 * `String.fromCharCode.apply(null, ...)` and only falling back per-codepoint
 * on multi-byte UTF-8 sequences.
 */

const ASCII_CHUNK_SIZE = 1024

export function decodeUtf8Buffer(buffer, byteLength) {
  const len =
    typeof byteLength === 'number' && byteLength >= 0
      ? Math.min(byteLength, buffer.byteLength)
      : buffer.byteLength
  if (len <= 0) return ''

  const bytes = new Uint8Array(buffer, 0, len)
  const parts = []
  let i = 0

  while (i < len) {
    // Fast path: scan contiguous ASCII run up to ASCII_CHUNK_SIZE
    const runStart = i
    const runLimit = Math.min(len, i + ASCII_CHUNK_SIZE)
    while (i < runLimit && bytes[i] < 128) {
      i++
    }
    if (i > runStart) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(runStart, i)))
      continue
    }

    // Multi-byte UTF-8 character
    const c = bytes[i++]
    if (c >= 192 && c < 224 && i < len) {
      const c2 = bytes[i++]
      parts.push(String.fromCharCode(((c & 31) << 6) | (c2 & 63)))
    } else if (c >= 224 && c < 240 && i + 1 < len) {
      const c2 = bytes[i++]
      const c3 = bytes[i++]
      parts.push(String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63)))
    } else if (c >= 240 && i + 2 < len) {
      const c2 = bytes[i++]
      const c3 = bytes[i++]
      const c4 = bytes[i++]
      const cp =
        (((c & 7) << 18) | ((c2 & 63) << 12) | ((c3 & 63) << 6) | (c4 & 63)) - 0x10000
      parts.push(String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)))
    }
  }

  return parts.length === 1 ? parts[0] : parts.join('')
}
