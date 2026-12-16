export type SchoolId = 'knu' | 'pnu';
export type School = {
  id: SchoolId;
  name: string;
  aliases: string[];
  description: string;
  boardHelp: string;
};
export const schools: School[] = [
  {
    id: 'knu',
    name: '경북대학교',
    aliases: ['경북대', 'KNU', 'Kyungpook'],
    description: '기본 학교 · 경북대 홈페이지·전자공학부',
    boardHelp:
      '경북대 홈페이지·전자공학부·SW교육원의 지원되는 공개 게시판 목록 주소',
  },
  {
    id: 'pnu',
    name: '부산대학교',
    aliases: ['부산대', 'PNU', 'Pusan', 'Busan'],
    description: '데모 학교 · 부산대 홈페이지·기계공학부',
    boardHelp: '부산대학교 홈페이지와 기계공학부의 지원되는 공지사항 목록 주소',
  },
];
export const defaultSchool = schools[0];
export function getSchool(id: unknown) {
  return id === null || id === undefined
    ? defaultSchool
    : schools.find((school) => school.id === id);
}
export function matchesSchool(school: School, query: string) {
  const normalize = (value: string) => value.replace(/\s/g, '').toLowerCase();
  return [school.name, ...school.aliases].some((label) =>
    normalize(label).includes(normalize(query)),
  );
}
// Explicitly supported official origins, never arbitrary user-supplied hosts.
export const mechanicalBoardDb: Record<string, string> = {
  '/new/sub05/sub01_01.php': 'hakbunotice',
  '/new/sub05/sub01_02.php': 'gradnotice',
  '/new/sub05/sub01_05.php': 'supervision',
  '/new/sub05/sub01_03.php': 'notice2',
};
export function mechanicalPublicUrl(url: URL) {
  if (
    !['me.pusan.ac.kr', 'www.me.pusan.ac.kr'].includes(url.hostname) ||
    !mechanicalBoardDb[url.pathname] ||
    url.username ||
    url.password ||
    url.port ||
    !['http:', 'https:'].includes(url.protocol)
  )
    return false;
  if (
    [...url.searchParams.keys()].some(
      (key) =>
        !['db', 'page', 'page_mode', 'seq'].includes(key) ||
        url.searchParams.getAll(key).length !== 1,
    )
  )
    return false;
  const mode = url.searchParams.get('page_mode') || '';
  if (
    url.searchParams.has('page') &&
    !/^[1-9]\d{0,3}$/.test(url.searchParams.get('page')!)
  )
    return false;
  if (mode === 'view')
    return (
      /^\d+$/.test(url.searchParams.get('seq') || '') &&
      Object.values(mechanicalBoardDb).includes(
        url.searchParams.get('db') || '',
      )
    );
  return (
    ['', 'list'].includes(mode) &&
    !url.searchParams.has('seq') &&
    (!url.searchParams.has('db') ||
      url.searchParams.get('db') === mechanicalBoardDb[url.pathname])
  );
}
export function schoolForUrl(value: string) {
  try {
    const url = new URL(value);
    // This specific public legacy notice reader supports HTTP while the
    // department's TLS endpoint is broken. No login/write routes are allowed.
    if (mechanicalPublicUrl(url)) return getSchool('pnu');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (url.port && url.port !== '443')
    )
      return undefined;
    if (url.hostname === 'knu.ac.kr' || url.hostname.endsWith('.knu.ac.kr'))
      return getSchool('knu');
    if (url.hostname === 'www.pusan.ac.kr') return getSchool('pnu');
  } catch {
    /* Unrecognized URLs are not eligible for collection. */
  }
  return undefined;
}
export function sourcesForSchool<T extends { url: string }>(
  sources: T[],
  school: SchoolId,
) {
  return sources.filter((source) => schoolForUrl(source.url)?.id === school);
}
export function schoolLocation(value: string, school: SchoolId) {
  const url = new URL(value);
  url.searchParams.set('school', school);
  return url.pathname + url.search + url.hash;
}
