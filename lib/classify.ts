// Classification decides whether a notice is something a student can actually
// apply to. Title keywords alone are not enough: "학술대회 개최 안내" and
// "상금 신청 안내" contain contest words but recruit nobody.
export const KINDS = [
  '공모전·대회',
  '교내 선발',
  '장학금',
  '교내 프로그램',
  '학술행사',
  '연구 참여',
  '결과·안내',
  '검토 필요',
] as const;
export type Kind = (typeof KINDS)[number];
// Kinds a student can apply to in the default contest view.
export const CONTEST_KIND: Kind = '공모전·대회';

export type Classification = {
  kind: Kind;
  // Short Korean reason shown to admins and used in tests.
  reason: string;
};

const CONTEST_WORD =
  /공모전|공모|경진\s*대회|경진|해커톤|hackathon|챌린지|challenge|콘테스트|contest|백일장|올림피아드|그랑프리|대회|competition/i;
// "대회" alone is ambiguous: 학술대회, 체육대회, 대회 개최 결과 ...
const STRONG_CONTEST =
  /공모전|경진\s*대회|해커톤|hackathon|챌린지|challenge|콘테스트|contest|백일장|올림피아드|아이디어\s*공모|작품\s*공모|competition/i;
const RECRUIT =
  /모집|참가\s*(?:신청|팀|자|접수|안내)|접수|신청|응모|공모|지원|참여자?\s*모집|제출|참가/;
const RESULT =
  /(?:선발|심사|선정|평가|최종|본선|예선)?\s*결과|수상자|수상작|합격자|선정자|당선작|당선자|시상식|입상자|발표\s*안내|결과\s*(?:안내|공고|발표)/;
const PRIZE_CLAIM =
  /상금\s*(?:신청|지급|수령)|시상금|포상금\s*(?:신청|지급)|장려금\s*지급/;
const ACADEMIC =
  /학술\s*(?:대회|행사|회의|발표회|세미나|심포지엄)|공동\s*학술|심포지엄|symposium|콜로키움|colloquium|포럼|forum|컨퍼런스|conference|학회\s*(?:개최|안내)|세미나\s*개최|워크숍\s*개최/i;
const RESEARCH =
  /실험\s*(?:참가자|참여자|대상자)|피험자|연구\s*참여(?:자)?|연구\s*대상자|설문\s*(?:조사\s*)?참여(?:자)?\s*모집|인터뷰\s*참여자|MRI|fMRI|뇌파|EEG|학부\s*연구생|학부연구생|연구원\s*모집|대학원생\s*모집|연구실\s*(?:인턴|모집)/i;
const SELECTION =
  /(?:팀|대표|후보|참가팀|교내)\s*선발|추가\s*팀\s*선발|교내\s*예선|대표\s*팀|학교\s*대표|선발전|추천\s*대상자\s*선발/;
const SCHOLARSHIP =
  /장학금|장학생|장학회|장학사정관|장학지원|학자금|근로학생|근로장학|(?:^|\s|\])장학(?:\s|$|\[)/;
const PROGRAM =
  /프로그램|모집|특강|교육|캠프|멘토|튜터|스터디|동아리|서포터|봉사|인턴|연수|설명회|박람회|체험|현장학습/;
const EVENT_ONLY =
  /(?:개최|행사)\s*(?:안내|알림|공지)?$|개최\s*안내|행사\s*안내|전시\s*안내|축제|기념식|개회식|폐회식/;
// Body signals that participants are being recruited.
const BODY_RECRUIT =
  /참가\s*(?:신청|자격|대상|방법)|응모\s*(?:자격|대상|방법|기간)|접수\s*(?:기간|방법|마감)|신청\s*(?:기간|방법|마감)|지원\s*(?:자격|방법|기간)|제출\s*(?:기간|마감|방법)|참가팀\s*모집|공모\s*(?:기간|대상|주제)/;
const BODY_ACADEMIC =
  /발표\s*(?:세션|논문)|기조\s*강연|좌장|토론자|학술\s*(?:대회|발표)|session|keynote/i;

export function classifyNotice(title: string, body = ''): Classification | null {
  const t = title.normalize('NFKC');
  const b = body.normalize('NFKC');
  const contestWord = CONTEST_WORD.test(t);
  // Ordered from most specific to least specific.
  if (RESEARCH.test(t))
    return { kind: '연구 참여', reason: '연구·실험 참여자 모집' };
  if (PRIZE_CLAIM.test(t))
    return { kind: '결과·안내', reason: '상금·시상금 신청 안내' };
  if (RESULT.test(t) && !/모집|접수|신청\s*안내/.test(t.replace(RESULT, '')))
    return { kind: '결과·안내', reason: '결과·수상자 발표' };
  if (ACADEMIC.test(t))
    return { kind: '학술행사', reason: '학술행사 개최 안내' };
  if (SELECTION.test(t) && (contestWord || /선발/.test(t)) && !SCHOLARSHIP.test(t))
    return { kind: '교내 선발', reason: '교내 대표·팀 선발' };
  if (SCHOLARSHIP.test(t)) return { kind: '장학금', reason: '장학 관련 공지' };
  if (contestWord) {
    const strong = STRONG_CONTEST.test(t);
    const recruitTitle = RECRUIT.test(t);
    if (b) {
      if (BODY_RECRUIT.test(b))
        return { kind: '공모전·대회', reason: '본문에 참가 신청·접수 정보' };
      if (BODY_ACADEMIC.test(b))
        return { kind: '학술행사', reason: '본문이 학술 발표 행사' };
      if (EVENT_ONLY.test(t) && !recruitTitle)
        return { kind: '결과·안내', reason: '행사 개최 안내(참가 모집 없음)' };
    }
    if (strong && (recruitTitle || /안내|공고|개최|연장|알림/.test(t)))
      return {
        kind: '공모전·대회',
        reason: recruitTitle ? '제목에 참가 모집' : '공모전·경진대회 안내',
      };
    if (strong) return { kind: '공모전·대회', reason: '공모전·경진대회 공고' };
    if (recruitTitle && /참가|모집|접수|응모/.test(t))
      return { kind: '공모전·대회', reason: '대회 참가 모집' };
    return { kind: '검토 필요', reason: '대회 성격 불명확(본문 확인 필요)' };
  }
  if (PROGRAM.test(t)) return { kind: '교내 프로그램', reason: '교내 프로그램' };
  return null;
}

// Backwards compatible helper: kind only.
export const classify = (title: string, body = ''): Kind | null =>
  classifyNotice(title, body)?.kind ?? null;

// Recruitment is closed when the title says so; the status is shown as a
// badge instead of leaving "(마감)" in the display title.
export function titleStatus(title: string): '마감' | null {
  return /[([]\s*마감\s*[)\]]|\s마감\s*$/.test(title) ? '마감' : null;
}

// Display titles drop the posting year (it differs every year) without leaving
// the punctuation that surrounded it. Information that distinguishes notices,
// like 1학기 or 제12회, is kept.
export function displayTitle(raw: string) {
  let s = raw.normalize('NFKC');
  s = s
    // Remove "(마감)" — status is shown separately.
    .replace(/[([]\s*마감\s*[)\]]/g, ' ')
    .replace(/[★☆]/g, ' ')
    // Years with optional suffix, including academic year forms like 2027.1학기.
    .replace(/(?<![\d])20\d{2}\s*(?:학년도|년도|년)?(?:\s*[.·-]\s*(?=[12]\s*학기))?/g, ' ')
    // Parenthesised application periods, even with weekday brackets inside:
    // (7/10(금)~7/15(수) 18:00까지), (~7/18 (목) 18:00까지)
    .replace(
      /\((?=(?:[^()]|\([^()]*\))*\d{1,2}[./]\s*\d{1,2})(?=(?:[^()]|\([^()]*\))*(?:[~∼]|까지|마감))(?:[^()]|\([^()]*\))*\)/g,
      ' ',
    )
    .replace(/\[(?=[^\]]*\d{1,2}[./]\s*\d{1,2})(?=[^\]]*(?:[~∼]|까지|마감))[^\]]*\]/g, ' ')
    // Dates and deadlines inside brackets: [~1/9], (~1.9), (∼1/9까지)
    .replace(/[([]\s*[~∼]\s*\d{1,2}[./]\s*\d{1,2}[^)\]]*[)\]]/g, ' ')
    .replace(/[:：]?\s*\d{1,2}[./]\s*\d{1,2}\.?\s*(?:\([^)]*\))?\s*(?:\d{1,2}:\d{2})?\s*(?:까지|마감)/g, ' ');
  // Clean residue repeatedly until stable.
  for (let i = 0; i < 4; i++) {
    const before = s;
    s = s
      .replace(/\(\s*[~∼\-.,·]*\s*\)/g, ' ')
      .replace(/\[\s*[~∼\-.,·]*\s*\]/g, ' ')
      .replace(/^\s*[.·,~∼\-:]+\s*/, '')
      .replace(/\]\s*[.·,]+\s*/g, '] ')
      .replace(/\)\s*[.·,]+\s*(?=[^\d\s])/g, ') ')
      .replace(/\s+[.·,]+\s+/g, ' ')
      .replace(/\s+([)\]])/g, '$1')
      .replace(/([([「『《])\s+/g, '$1')
      .replace(/\s+([」』》])/g, '$1')
      .replace(/^"\s+/, '"')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (s === before) break;
  }
  return s;
}

// One-off recruitment by an individual lab or professor is not an annual
// event, so it never becomes a forecast.
export function oneOff(title: string) {
  return (
    /[[(]\s*[가-힣]{2,4}\s*교수(?:님)?\s*[\])]|[가-힣]{2,4}\s*교수\s*(?:연구실|랩)|학부\s*연구생|학부연구생|상시|수시\s*모집|연구실\s*인턴/.test(
      title,
    ) || /연구 참여/.test(classify(title) || '')
  );
}
