// Large contests run by national bodies and associations, with the application
// dates of past years that were read on the page each record links to. They
// give a forecast from the first day, before our own collection has seen a
// contest twice, and keep one contest together when its name changes.
//
// Rules for this list: a date goes in only when the linked page states it, a
// start nobody stated stays out, and a contest without dates stays listed as
// "not confirmed yet" instead of being guessed at.
import type { Posting } from './db.ts';
import { KEY_RULES, seriesKey } from './text.ts';

export type PastCall = { title: string; start?: string; end: string; url: string };
export type Major = {
  id: string;
  name: string;
  host: string;
  /** Matched against the title without years, editions, spaces and signs. */
  match: RegExp;
  not?: RegExp;
  /** The contest's own page, as its notice gives it. */
  site: string | null;
  past: PastCall[];
};

export const MAJORS: Major[] = [
  {
    id: 'stat-data', name: '국가데이터 활용대회', host: '국가데이터처(옛 통계청)',
    match: /(?:통계데이터|국가데이터)(?:분석)?활용대회/, site: 'https://data.kostat.go.kr/sbchome/index.do',
    past: [
      { title: '2026년 국가데이터 활용대회', start: '2026-04-06', end: '2026-05-07', url: 'https://thinkyou.co.kr/contest/62202' },
      { title: '2025년 통계데이터 활용대회', start: '2025-03-27', end: '2025-04-30', url: 'https://newsseoul.co.kr/news/view/1065583819146628' },
      { title: '2024년 통계데이터 활용대회', start: '2024-05-08', end: '2024-06-21', url: 'https://newsseoul.co.kr/news/view/1065580819438849' },
    ],
  },
  {
    id: 'bok-policy', name: '통화정책 경시대회', host: '한국은행',
    match: /통화정책경시대회/, site: 'https://www.bok.or.kr/portal/main/contents.do?menuNo=200495',
    past: [
      { title: '2026 통화정책 경시대회', start: '2026-05-22', end: '2026-05-27', url: 'https://www.bok.or.kr/portal/main/contents.do?menuNo=200495' },
      { title: '2025 통화정책 경시대회', start: '2025-05-26', end: '2025-05-28', url: 'https://view.asiae.co.kr/en/article/2025040718152187711' },
      { title: '2023 통화정책 경시대회', start: '2023-05-22', end: '2023-05-24', url: 'https://www.metroseoul.co.kr/article/20230315500043' },
    ],
  },
  {
    id: 'cpu', name: '캠퍼스 특허 유니버시아드', host: '지식재산처, 한국발명진흥회',
    match: /캠퍼스특허(?:전략)?유니버시아드/, not: /참여기업|후원기업/, site: 'https://www.kipa.org/cpu',
    past: [
      { title: '2025년 캠퍼스 특허 유니버시아드', start: '2025-04-04', end: '2025-05-30', url: 'https://newsseoul.co.kr/news/view/1065583819259528' },
      { title: '2024년 캠퍼스 특허 유니버시아드', start: '2024-03-28', end: '2024-05-17', url: 'https://newsseoul.co.kr/news/view/1065582021203358' },
    ],
  },
  {
    id: 'd2b', name: 'D2B 디자인페어', host: '지식재산처, 한국무역협회',
    match: /d2b.{0,18}(?:디자인페어|designfair)/, not: /참여기업|기업신청/, site: 'https://www.kipa.org/d2b',
    past: [
      { title: '2026년 D2B 디자인페어', start: '2026-03-04', end: '2026-06-19', url: 'https://www.kipa.org/d2b' },
      { title: '2025년 D2B 디자인페어', start: '2025-04-25', end: '2025-06-17', url: 'https://yid.yonsei.ac.kr/wp-content/uploads/2025/04/2025년-D2B디자인페어-공고문.pdf' },
    ],
  },
  {
    id: 'tour-data', name: '관광데이터 활용 공모전', host: '한국관광공사',
    match: /관광데이터활용공모전/, site: null,
    past: [
      { title: '2026 관광데이터 활용 공모전', start: '2026-03-30', end: '2026-05-06', url: 'https://thinkyou.co.kr/contest/62027' },
      { title: '2025 관광데이터 활용 공모전', start: '2025-04-03', end: '2025-05-07', url: 'https://www.starnewskorea.com/business-life/2025/04/03/2025040309582869743' },
      { title: '2024 관광데이터 활용 공모전', end: '2024-05-09', url: 'https://www.kukinews.com/article/view/kuk202404030057' },
    ],
  },
  {
    id: 'u300', name: '학생 창업유망팀 300+', host: '교육부, 한국연구재단',
    match: /학생창업유망팀300/, site: 'https://www.u300.kr',
    past: [
      { title: '2026 학생 창업유망팀 300+', end: '2026-04-27', url: 'https://www.sungshin.ac.kr/bbs/main_eng/5005/154186/artclView.do' },
      { title: '2025 학생 창업유망팀 300+', end: '2025-04-30', url: 'https://architecture.snu.ac.kr/wp-content/uploads/2025/04/20250411_002616.pdf' },
      { title: '2024 학생 창업유망팀 300+', end: '2024-04-30', url: 'https://cse.snu.ac.kr/ko/community/notice/22889' },
    ],
  },
  {
    id: 'kia-grand', name: '대한민국건축대전 국제 일반공모전', host: '한국건축가협회',
    match: /대한민국건축대전.{0,8}공모전/, site: 'https://www.kia.or.kr/competition/compet_korea_notice.php',
    past: [
      { title: '2026 제45회 대한민국건축대전 국제 일반공모전', start: '2026-04-20', end: '2026-06-26', url: 'https://archi.jnu.ac.kr/bbs/archi/1035/840512/download.do' },
      { title: '2025 제44회 대한민국건축대전 국제 일반공모전', start: '2025-04-18', end: '2025-06-27', url: 'https://allforyoung-homepage-maycan.s3.ap-northeast-2.amazonaws.com/media/post_files/2025/05/26/2025_%EC%A0%9C44%ED%9A%8C_%EB%8C%80%ED%95%9C%EB%AF%BC%EA%B5%AD%EA%B1%B4%EC%B6%95%EB%8C%80%EC%A0%84_%EA%B5%AD%EC%A0%9C_%EC%9D%BC%EB%B0%98%EA%B3%B5%EB%AA%A8%EC%A0%84_%EC%83%81%EC%84%B8%EA%B3%B5%EA%B3%A0%EA%B5%AD%EB%AC%B8_250410.pdf' },
    ],
  },
  {
    id: 'kidp-design', name: '대한민국디자인전람회', host: '산업통상부, 한국디자인진흥원',
    match: /대한민국디자인전람회/, not: /청소년디자인전람회/, site: 'https://award.kidp.or.kr',
    past: [
      { title: '2026년 제61회 대한민국디자인전람회', start: '2026-05-01', end: '2026-06-30', url: 'https://award.kidp.or.kr' },
      { title: '2024년 제59회 대한민국디자인전람회', start: '2024-05-01', end: '2024-06-30', url: 'https://thinkyou.co.kr/contest/43797' },
    ],
  },
  {
    id: 'kma-bigdata', name: '날씨 빅데이터 콘테스트', host: '기상청',
    match: /날씨빅데이터(?:콘테스트|경진대회)/, site: null,
    past: [
      { title: '2026 날씨 빅데이터 콘테스트', start: '2026-05-01', end: '2026-05-31', url: 'https://thinkyou.co.kr/mobile/contest/62737/' },
      { title: '2024 날씨 빅데이터 콘테스트', start: '2024-05-03', end: '2024-06-10', url: 'https://magazine.hankyung.com/job-joy/article/202405071655d' },
    ],
  },
  {
    id: 'embedded', name: '임베디드SW경진대회', host: '산업통상부, 임베디드소프트웨어·시스템산업협회',
    match: /임베디드(?:sw|소프트웨어)경진대회/, site: null,
    past: [
      { title: '제24회 임베디드SW경진대회', start: '2026-05-06', end: '2026-09-04', url: 'https://www.theteams.kr/activities/page/320087/lc' },
      { title: '제23회 임베디드SW경진대회(자유공모)', end: '2025-09-04', url: 'https://www.etnews.com/20250602000129' },
    ],
  },
  {
    id: 'ftc-moot', name: '모의공정거래위원회 경연대회', host: '공정거래위원회',
    match: /모의공정거래위원회/, site: null,
    past: [
      { title: '2026년 제24회 모의공정거래위원회 경연대회', end: '2026-06-04', url: 'https://law.khu.ac.kr/data/file/07_01_02_03/2746507471_PX8oj4KY_339c1964291a306b71bce25b3209552a8c482ad3.pdf' },
      { title: '2025년 제23회 모의공정거래위원회 경연대회', end: '2025-05-22', url: 'https://law.khu.ac.kr/data/file/07_01_02_01/2746507471_ne06p4jB_9c175b7a061d2c2a384cf7a76ceec54279366a7a.pdf' },
    ],
  },
  {
    id: 'fss-contest', name: '금융공모전', host: '금융감독원',
    match: /^(?:금융감독원)?금융공모전/, site: null,
    past: [
      { title: '제21회 금융공모전', start: '2026-06-17', end: '2026-09-02', url: 'https://view.asiae.co.kr/article/2026061706051518791' },
      { title: '제19회 금융공모전', start: '2024-06-17', end: '2024-09-04', url: 'https://www.metroseoul.co.kr/article/20240617500452' },
    ],
  },
  {
    id: 'kosac', name: '대한민국 대학생 광고대회(KOSAC)', host: '문화체육관광부, 한국광고총연합회',
    match: /대한민국대학생광고대회|^kosac/, not: /영상콘텐츠|young|영코삭|지역대회/, site: 'https://kosac.ad.co.kr/',
    past: [
      { title: '2026 대한민국 대학생 광고대회(KOSAC)', start: '2026-11-02', end: '2026-11-09', url: 'https://kosac.ad.co.kr/data//files/4/d3/orig.pdf' },
      { title: '2025 대한민국 대학생 광고대회(KOSAC)', start: '2025-05-07', end: '2025-05-15', url: 'https://thinkyou.co.kr/contest/52610/' },
    ],
  },
  {
    id: 'oss', name: '오픈소스 개발자대회', host: '과학기술정보통신부, 정보통신산업진흥원',
    match: /(?:공개sw|공개소프트웨어|오픈소스(?:sw|소프트웨어)?)개발자대회/, site: 'https://www.oss.kr/pages/2',
    past: [
      { title: '2026 오픈소스 개발자대회', start: '2026-06-15', end: '2026-07-17', url: 'https://eiec.kdi.re.kr/policy/materialView.do?num=282691' },
    ],
  },
  {
    id: 'kosis', name: '국가승인통계 활용 디지털콘텐츠 공모전', host: '국가데이터처(옛 통계청)',
    match: /국가승인통계.{0,10}콘텐츠공모전/, site: 'https://kosis.kr/contest/index.do',
    past: [
      { title: '제13회 국가승인통계 활용 디지털콘텐츠 공모전', start: '2026-04-30', end: '2026-07-12', url: 'https://kosis.kr/contest/index.do' },
    ],
  },
  {
    id: 'archi-award', name: '한국건축문화대상(학생설계 부문)', host: '국토교통부',
    match: /한국건축문화대상/, site: null,
    past: [
      { title: '2026 한국건축문화대상(학생설계 부문)', start: '2026-07-27', end: '2026-07-31', url: 'https://www.cku.ac.kr/bbs/cku_kr/1202/152218/download.do' },
    ],
  },
  {
    id: 'open-data', name: '범정부 공공데이터·AI 활용 창업경진대회', host: '행정안전부',
    match: /범정부공공데이터/, site: 'https://www.data.go.kr/suc/startup.do',
    past: [],
  },
];

const PREFIX = 'major:';
export const majorKey = (m: Major) => PREFIX + m.id;
export const majorByKey = (key: string) => (key.startsWith(PREFIX) ? MAJORS.find((m) => majorKey(m) === key) ?? null : null);

/** The listed contest a title (or an older series key) belongs to. */
export function majorOf(text: string): Major | null {
  const t = seriesKey(text);
  return MAJORS.find((m) => m.match.test(t) && !m.not?.test(t)) ?? null;
}

/** The key that lines a notice up with its earlier years. */
export function keyFor(title: string, schoolId: string | null): string {
  // A school's own notice about a contest ("교내 설명회") is not the contest's call.
  const m = schoolId === null ? majorOf(title) : null;
  return m ? majorKey(m) : seriesKey(title);
}

/** Changes whenever the list's names or the key rules do, so stored keys are worked out again. */
export const MAJORS_VERSION = String(
  [...`${KEY_RULES}|${MAJORS.map((m) => `${m.id}${m.match}${m.not ?? ''}`).join('|')}`].reduce((h, c) => ((h << 5) + h + c.charCodeAt(0)) | 0, 5381) >>> 0,
);

/** The confirmed past calls as postings, so forecasts treat them like any other. */
export function confirmedCalls(): Posting[] {
  let id = 0;
  return MAJORS.flatMap((m) =>
    m.past.map((c) => ({
      id: --id, // never a stored row's id
      sourceId: null,
      sourceName: m.host,
      schoolId: null,
      title: c.title,
      url: c.url,
      category: 'contest' as const,
      seriesKey: majorKey(m),
      postedAt: null,
      applyStart: c.start ?? null,
      applyEnd: c.end,
      organizer: m.host,
      followUp: false,
      manual: false,
      upcoming: false,
      homeUrl: m.site,
      prize: null,
    })),
  );
}
