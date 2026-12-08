import { maxMemberNameLength } from '../api';

/**
 * The trimmed name a Member may save, or null when it is empty or longer than the join screen allows.
 * Mirrors the join screen's own limit.
 */
export function cleanMemberName(raw: string): string | null {
  const name = raw.trim();
  return name === '' || name.length > maxMemberNameLength ? null : name;
}

/** Exactly one Member is the last Member; an empty or not-yet-loaded roster lets the server decide. */
export function canRemoveMember(memberCount: number): boolean {
  return memberCount !== 1;
}

/** Leaving is the same count rule: the Family must keep one Member. */
export function canLeaveFamily(memberCount: number): boolean {
  return memberCount !== 1;
}
