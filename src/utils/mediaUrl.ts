/**
 * An image address from the API, or null unless it's a full http(s) one. Normalised, so
 * nothing in it can break out of a CSS `url("…")`.
 */
export function toMediaUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}
