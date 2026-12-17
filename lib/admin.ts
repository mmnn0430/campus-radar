// One shared admin password (ADMIN_PASSWORD) protects everything that changes
// sources or collected data. Without it, local development is open and a
// deployed site has no admin at all.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'cr_admin';
const token = (pw: string) => createHmac('sha256', pw).update('campus-radar-admin-v1').digest('base64url');

export function adminConfigured() {
  return !!process.env.ADMIN_PASSWORD;
}
export async function isAdmin() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return process.env.NODE_ENV !== 'production';
  const got = (await cookies()).get(COOKIE)?.value;
  if (!got) return false;
  const want = token(pw);
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
/** Checks a submitted password and sets the admin cookie for 30 days. */
export async function logIn(password: string) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || password.length !== pw.length || !timingSafeEqual(Buffer.from(password), Buffer.from(pw))) return false;
  (await cookies()).set(COOKIE, token(pw), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
  return true;
}
export async function logOut() {
  (await cookies()).delete(COOKIE);
}
