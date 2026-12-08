import { HttpError } from './_http.js';

export const maxMemberNameLength = 40;

/** Trims one Member name and answers invalid_name for an empty or over-long result. */
export function readMemberName(body: Record<string, unknown>): string {
  const value = body.name;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid_body');
  }

  const name = value.trim();
  if (name === '' || name.length > maxMemberNameLength || name.includes('\u0000')) {
    throw new HttpError(400, 'invalid_name');
  }
  return name;
}
