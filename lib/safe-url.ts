// Only public http(s) addresses can be added as sources, so the server is
// never asked to fetch its own network.
export function checkPublicUrl(raw: string, { forCollecting = true } = {}): URL {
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
  if (forCollecting && /(^|\.)linkareer\.com$/.test(h))
    throw new Error('링커리어는 이용약관상 자동 수집이 금지되어 있어요. 공고를 직접 등록해 주세요.');
  return u;
}
