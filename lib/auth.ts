// Sites dispatch adds these headers for signed-in visitors; they are never
// read from the query string or body.
export type Viewer = { id: string; email: string | null; name: string | null };
export function viewer(request: Request): Viewer | null {
  const id = request.headers.get('oai-authenticated-user-id')?.trim();
  if (!id) return null;
  return {
    id,
    email: request.headers.get('oai-authenticated-user-email')?.trim() || null,
    name: request.headers.get('oai-authenticated-user-full-name')?.trim() || null,
  };
}
// Administrators are listed in the ADMIN_EMAILS (comma separated) or
// ADMIN_USER_IDS site environment variables. With neither set, nobody is an
// administrator: management stays read-only instead of open to everyone.
export function isAdmin(
  v: Viewer | null,
  env: { ADMIN_EMAILS?: string; ADMIN_USER_IDS?: string },
) {
  if (!v) return false;
  const list = (s?: string) =>
    (s || '')
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
  return (
    (!!v.email && list(env.ADMIN_EMAILS).includes(v.email.toLowerCase())) ||
    list(env.ADMIN_USER_IDS).includes(v.id.toLowerCase())
  );
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get('Origin');
  return (
    (!origin || origin === new URL(request.url).origin) &&
    request.headers.get('Sec-Fetch-Site') !== 'cross-site'
  );
}
export const json = (data: unknown, status = 200, privateData = true) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': privateData ? 'private, no-store' : 'no-store',
      ...(privateData ? { Vary: 'oai-authenticated-user-id' } : {}),
    },
  });
export async function readJson<T>(request: Request, limit = 8192): Promise<T> {
  if (!request.headers.get('Content-Type')?.startsWith('application/json'))
    throw new Error('올바른 형식으로 요청해 주세요.');
  const text = await request.text();
  if (text.length > limit) throw new Error('입력 내용이 너무 길어요.');
  return JSON.parse(text) as T;
}
