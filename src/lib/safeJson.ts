export async function parseJsonResponse<T>(
  res: Response,
  fallbackError = 'Service returned an invalid response.'
): Promise<{ data: T | null; rawText: string; isHtml: boolean }> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    return { data: null, rawText, isHtml: false };
  }

  const looksLikeHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html');

  if (looksLikeHtml) {
    return { data: null, rawText, isHtml: true };
  }

  try {
    return { data: JSON.parse(trimmed) as T, rawText, isHtml: false };
  } catch {
    return { data: null, rawText, isHtml: false };
  }
}

export async function readApiJson<T extends { error?: string }>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const { data, isHtml } = await parseJsonResponse<T>(res, fallbackError);

  if (isHtml) {
    throw new Error(
      res.status >= 500
        ? `Payment/API server is temporarily unavailable (HTTP ${res.status}). Refresh the page and retry.`
        : `Endpoint returned an HTML page instead of JSON (HTTP ${res.status}). Please refresh and retry.`
    );
  }

  if (!data) {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    throw new Error(fallbackError);
  }

  if (!res.ok) {
    throw new Error(data.error || `${fallbackError} (HTTP ${res.status})`);
  }

  return data;
}
