// A person without an account is recognised by a random key kept in a cookie
// on their browser. The database only ever stores a hash of it, so the hash
// can go in a calendar link without letting anyone change that person's boards.
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { ownerOf } from './owner.ts';
export { isOwnerId, ownerOf } from './owner.ts';

const COOKIE = 'cr_me';
const VALID = /^[A-Za-z0-9_-]{32,64}$/;

/** This browser's owner id, or null if it has never connected a board. */
export async function myId(): Promise<string | null> {
  const key = (await cookies()).get(COOKIE)?.value;
  return key && VALID.test(key) ? ownerOf(key) : null;
}
/** This browser's owner id, creating the key on first use (server actions only). */
export async function ensureMyId(): Promise<string> {
  const jar = await cookies();
  let key = jar.get(COOKIE)?.value;
  if (!key || !VALID.test(key)) {
    key = randomBytes(32).toString('base64url');
    jar.set(COOKIE, key, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 400 });
  }
  return ownerOf(key);
}
