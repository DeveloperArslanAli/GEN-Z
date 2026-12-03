export const SAFE_NEXT_PATH_REGEX = /^\/[^/\\]/;
const CONTROL_OR_WHITESPACE_REGEX = /[\u0000-\u0020\u007F]/;

export function sanitizeNextPath(rawNext: unknown, fallback = '/'): string {
  if (typeof rawNext !== 'string') {
    return fallback;
  }
  const trimmed = rawNext.trim();
  if (!trimmed) {
    return fallback;
  }
  if (CONTROL_OR_WHITESPACE_REGEX.test(trimmed)) {
    return fallback;
  }
  if (trimmed !== '/' && !SAFE_NEXT_PATH_REGEX.test(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'http://127.0.0.1');
    if (parsed.origin !== 'http://127.0.0.1') {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return trimmed;
}
