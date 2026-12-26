import type { Category } from './text.ts';

export type School = { id: string; name: string; homepage: string };

// Homepages only: each school's career, scholarship and international office
// boards differ, so students connect the boards they actually read.
export const SCHOOLS: School[] = [
  { id: 'knu', name: '경북대학교', homepage: 'https://www.knu.ac.kr/' },
  { id: 'pnu', name: '부산대학교', homepage: 'https://www.pusan.ac.kr/' },
  { id: 'snu', name: '서울대학교', homepage: 'https://www.snu.ac.kr/' },
  { id: 'yonsei', name: '연세대학교', homepage: 'https://www.yonsei.ac.kr/' },
  { id: 'korea', name: '고려대학교', homepage: 'https://www.korea.ac.kr/' },
  { id: 'skku', name: '성균관대학교', homepage: 'https://www.skku.edu/' },
  { id: 'hanyang', name: '한양대학교', homepage: 'https://www.hanyang.ac.kr/' },
  { id: 'kaist', name: 'KAIST', homepage: 'https://www.kaist.ac.kr/' },
  { id: 'postech', name: 'POSTECH', homepage: 'https://www.postech.ac.kr/' },
  { id: 'cnu', name: '충남대학교', homepage: 'https://plus.cnu.ac.kr/' },
  { id: 'jnu', name: '전남대학교', homepage: 'https://www.jnu.ac.kr/' },
  { id: 'inha', name: '인하대학교', homepage: 'https://www.inha.ac.kr/' },
];
export const schoolName = (id: string | null) =>
  (id && SCHOOLS.find((s) => s.id === id)?.name) || id || '';

/** The kinds of school boards students usually want, with what they hold. */
export const BOARD_TYPES: { category: Category; label: string; hint: string }[] = [
  { category: 'career', label: '진로취업(경력개발)센터', hint: '채용·인턴·취업 프로그램, 기업 공모전' },
  { category: 'scholarship', label: '장학 공지', hint: '교내·교외 장학금 모집' },
  { category: 'intl', label: '국제처(국제교류)', hint: '교환학생·해외연수·어학 프로그램' },
  { category: 'etc', label: '학교·학과 공지', hint: '교내 공모전, 학과 행사' },
];

// Checked 2026-12-26: home.knu.ac.kr and international.knu.ac.kr robots.txt say "Disallow: /H*".
const KNU_HOME = '학교 홈페이지 시스템(home.knu.ac.kr)의 robots.txt가 자동 수집을 막고 있어요';

/** Boards already checked to render as a plain list, offered with one click. */
export const KNOWN_BOARDS: Record<string, { name: string; url: string; category: Category; pageParam: string; pages?: number }[]> = {
  knu: [
    { name: '경북대 공지', url: 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=1&menu_idx=67', category: 'etc', pageParam: 'pageIndex', pages: 27 },
    { name: '경북대 학사공지', url: 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/stdList.action?menu_idx=42', category: 'etc', pageParam: 'pageIndex', pages: 27 },
    { name: '경북대 행사', url: 'https://www.knu.ac.kr/wbbs/wbbs/bbs/btin/list.action?bbs_cde=11&menu_idx=73', category: 'etc', pageParam: 'pageIndex', pages: 27 },
    { name: '경북대 창업 공지', url: 'https://iac.knu.ac.kr/changup/Board?menuId=MENU_CHANGUP0051', category: 'career', pageParam: 'page', pages: 32 },
  ],
  pnu: [
    { name: '부산대 공지', url: 'https://www.pusan.ac.kr/kor/CMS/Board/Board.do?mCode=MN095', category: 'etc', pageParam: 'page' },
  ],
};

/**
 * Boards students need that cannot be read automatically, with the reason.
 * They are shown as links so nobody mistakes them for connected boards.
 */
export const UNREACHABLE_BOARDS: Record<string, { name: string; url: string; category: Category; reason: string }[]> = {
  knu: [
    { name: '진로취업과 공지', url: 'https://knujob.knu.ac.kr/', category: 'career', reason: KNU_HOME },
    { name: '장학 공지(장학복지)', url: 'https://ssw.knu.ac.kr/', category: 'scholarship', reason: KNU_HOME },
    { name: '국제처 공지', url: 'https://international.knu.ac.kr/', category: 'intl', reason: KNU_HOME },
    { name: '정부초청 장학', url: 'https://home.knu.ac.kr/HOME/global/sub.htm?nav_code=glo1711940030', category: 'scholarship', reason: KNU_HOME },
  ],
};

/** External sources. Linkareer forbids automated collection, so it is link-only. */
export const EXTERNAL_LINKS = [
  { name: '링커리어', url: 'https://linkareer.com/list/contest', note: '공모전·대외활동 (자동 수집 안 함, 직접 확인 후 등록)' },
  { name: '위비티', url: 'https://www.wevity.com/', note: '공모전 (자동 수집)' },
  { name: '한국장학재단', url: 'https://www.kosaf.go.kr/', note: '국가·교외 장학금' },
  { name: '씽굿', url: 'https://www.thinkcontest.com/', note: '공모전 (자동 수집 안 함, 직접 확인 후 등록)' },
];
