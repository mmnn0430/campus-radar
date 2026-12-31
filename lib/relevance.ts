// Notices that are not opportunities for university students: ads, calls for
// children or teenagers, staff hiring and routine school administration.
// Hidden by default and listed on /hidden, where anyone can bring one back.
import type { Category } from './text.ts';

const AD = /(?:준비\s*중이라면|과\s*함께[!?]|와\s*함께[!?]|함께하세요|할인|특가|수강생|수강료|무료\s*(?:상담|체험|진단)|교정\s*서비스|첨삭\s*서비스|컨설팅|쿠폰|구매\s*(?:시|하면)|후기\s*이벤트|광고(?!.{0,14}(?:공모|대회|경진|경연|콘테스트|어워드|어워즈|챌린지|대상|광고제))(?!제))/;
const YOUNG = /(?:초등|중학생|중·고|중고등|중고생|고등학생|고교생|청소년|어린이|유아|아동|10대|초·중·고|키즈)/;
const ADULT_OK = /(?:대학|청년|일반인|누구나|전\s*국민|대국민|제한\s*없음|성인|일반부)/;
const STAFF = /(?:교원|교수|전임|강사|직원|교직원|계약직|기간제|공무직|무기계약직)\s*(?:\([^)]*\)\s*)?(?:초빙|채용|공개\s*채용|모집)/;
const ADMIN = new RegExp(
  [
    '수강\\s*(?:신청|정정|철회|꾸러미)', '계절학기', '성적\\s*(?:공시|입력|정정|확인|이의)', '시험\\s*(?:시간표|일정|감독)', '휴강', '보강',
    '졸업\\s*(?:논문|사정|요건|시험|예정자|유예)', '학위\\s*(?:수여|청구|논문)', '등록금\\s*(?:납부|고지|반환|분할)', '휴학', '복학', '자퇴', '전과', '재입학', '학적',
    '입찰', '계약\\s*(?:체결|공고)', '공사', '정전', '단수', '휴무', '휴관', '운영\\s*시간', '셔틀', '주차', '통학\\s*버스',
    '방역', '소독', '보안\\s*점검', '(?:시스템|서버|홈페이지)\\s*(?:점검|중단|개편)', '개인정보', '규정\\s*(?:개정|제정)', '학칙', '회의록', '선거', '학생증', '분실물',
  ].join('|'),
);

/** Why a notice is hidden by default, or null when it looks like an opportunity. */
export function noiseReason(title: string, category: Category): string | null {
  const t = title.normalize('NFKC');
  if (AD.test(t)) return '광고·홍보';
  if (YOUNG.test(t) && !ADULT_OK.test(t)) return '대학생 대상이 아님';
  if (STAFF.test(t)) return '교직원 채용';
  if (category === 'etc' && ADMIN.test(t)) return '학교 행정 공지';
  return null;
}
