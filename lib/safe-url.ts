// Only public http(s) addresses can be added as sources, so the server is
// never asked to fetch its own network, and never a site that forbids it.
import { isHostBlocked } from './db.ts';
import { automationBlocked } from './policy.ts';
import { eunNeun } from './josa.ts';

export async function checkPublicUrl(raw: string, { forCollecting = true } = {}): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error('주소 형식이 올바르지 않습니다');
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error('http 또는 https 주소만 쓸 수 있습니다');
  if (u.username || u.password) throw new Error('아이디·비밀번호가 들어간 주소는 쓸 수 없습니다');
  const h = u.hostname.toLowerCase();
  if (
    h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') ||
    /^(?:127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(h) ||
    h.startsWith('[') || /^\d+$/.test(h)
  )
    throw new Error('공개 인터넷 주소만 쓸 수 있습니다');
  const blocked = automationBlocked(h);
  if (forCollecting && blocked)
    throw new Error(`${eunNeun(blocked.name)} 자동으로 모을 수 없어요(${blocked.reason}). 공고를 직접 등록해 주세요.`);
  const excluded = await isHostBlocked(h);
  if (excluded) throw new Error(`이 사이트는 수집 제외 목록에 있어요: ${excluded.reason}`);
  return u;
}
