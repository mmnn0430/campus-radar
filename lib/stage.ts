// What a notice asks of a student. Only calls (apply, sign up, take part)
// are worth preparing for, so forecasts and "start preparing" dates are made
// from calls alone; results, minutes and rule changes recur too, but nobody
// prepares for them.

export type Stage = 'call' | 'result' | 'admin' | 'academic' | 'info';

const MORE = /추가\s*(?:모집|선발|접수)(?!\s*(?:결과|합격|선발자|선정자))/;
const RESULT = new RegExp(
  [
    '수상자', '합격자', '선발자', '선정자', '당선작', '당선자', '입상자', '명단',
    '(?:선발|선정|심사|평가|모집)\\s*결과', '결과\\s*(?:발표|공고|안내|공개|알림|보고)', '최종\\s*(?:선정|선발|합격)',
    '확정\\s*(?:안내|공고|알림)', '시상식', '면접\\s*(?:대상자|일정)', '상장\\s*수령', '배정\\s*결과',
  ].join('|'),
);
const ADMIN = new RegExp(
  [
    '회의\\s*(?:결과|록)', '위원회\\s*(?:회의|개최)', '자체\\s*점검', '점검\\s*결과', '평가\\s*보고서', '자체\\s*종합\\s*평가',
    '실적', '예산', '결산', '집행\\s*내역', '규정', '학칙', '지침', '개정\\s*\\(?안', '제정\\s*\\(?안', '공시\\s*송달', '의견\\s*조회',
    '비용\\s*(?:계획|자체\\s*점검)', '정보\\s*공개', '만족도', '설문', '청렴도', '변상금', '국유재산', '노동조합', '안전\\s*관리\\s*계획', '위험성\\s*평가',
    '강의\\s*평가', '사칭', '주의\\s*안내', '보안\\s*안내',
  ].join('|'),
);
// Coursework and degree paperwork: students do apply, but these are routine
// steps of a degree, not opportunities to prepare for.
const ACADEMIC = new RegExp(
  [
    '학위\\s*(?:신청|수여|청구|논문)', '석사\\s*학위', '졸업\\s*(?:자격|사정|요건|시험|논문|유예|인정)', '교직', '이수\\s*대상자', '(?:복수|연계|융합|부|자기설계)\\s*전공\\s*(?:신청|이수|선발)', '학과\\s*선택', '전공\\s*선택',
    '대체\\s*학점', '학점\\s*(?:인정|교류)', '연계\\s*과정', '인성\\s*검사', '심폐\\s*소생술', '수강\\s*(?:신청|정정|철회)', '계절\\s*(?:학기|수업)',
    '재입학', '휴학', '복학', '전과', '조기\\s*졸업', '논문\\s*(?:제출|심사)',
  ].join('|'),
);
const CALL = new RegExp(
  [
    '모집', '신청', '접수', '공모', '참가', '참여', '지원자', '지원\\s*사업', '선발\\s*(?:안내|공고|계획)?$', '선발\\s*(?:안내|공고|계획)',
    '장학생', '교육생', '수강생', '연수생', '서포터즈', '기자단', '홍보대사', '대회', '경진', '챌린지', '해커톤', '캠프', '인턴',
    '추천\\s*대상자', '공개\\s*채용', '채용', 'recruit', 'apply', 'call\\s+for',
  ].join('|'),
  'i',
);

export function stageOf(title: string): Stage {
  const t = title.normalize('NFKC');
  if (MORE.test(t)) return 'call';
  if (RESULT.test(t)) return 'result';
  if (ADMIN.test(t)) return 'admin';
  if (ACADEMIC.test(t)) return 'academic';
  if (CALL.test(t)) return 'call';
  return 'info';
}

/**
 * Whether a recurring notice is worth a forecast. School boards mix calls
 * with everything else, so their notices must read as a call; external
 * contest boards list only calls, so anything not a result counts.
 */
export function forecastable(title: string, fromSchool: boolean): boolean {
  const s = stageOf(title);
  return fromSchool ? s === 'call' : s === 'call' || s === 'info';
}

/** Days before an expected opening to start preparing, by kind of opportunity. */
export const LEAD_DAYS = { scholarship: 21, contest: 30, activity: 14, career: 21, intl: 60, etc: 14 } as const;
