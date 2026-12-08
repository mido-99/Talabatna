export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = 'HttpError';
  }
}

export function json(status: number, body: unknown): Response {
  return Response.json(body, { status });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return json(error.status, { error: error.code });
  }
  console.error('Unhandled API error:', error instanceof Error ? error.name : typeof error);
  return json(500, { error: 'internal_error' });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new HttpError(400, 'invalid_body');
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'invalid_body');
  }
  return value as Record<string, unknown>;
}

export function requiredString(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid_body');
  }

  const trimmed = value.trim();
  if (trimmed === '') {
    throw new HttpError(400, 'invalid_body');
  }
  return trimmed;
}

export function uuidParam(value: string | null): string {
  if (
    value === null ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw new HttpError(400, 'invalid_member');
  }
  return value.toLowerCase();
}
