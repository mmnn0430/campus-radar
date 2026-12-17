// Owner ids: a hash of the random key in a person's browser cookie.
import { createHash } from 'node:crypto';

/** The id stored with someone's boards, derived from their browser key. */
export function ownerOf(key: string) {
  return createHash('sha256').update('campus-radar-owner-v1:' + key).digest('base64url').slice(0, 24);
}
/** Checks an owner id from a calendar link. */
export function isOwnerId(v: string | null | undefined): v is string {
  return !!v && /^[A-Za-z0-9_-]{24}$/.test(v);
}
