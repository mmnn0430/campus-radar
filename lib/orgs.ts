// Who runs a contest, told from the organizer's name: central government,
// national public bodies, national associations, local government or a
// university. Names only: how big a contest is cannot be read from them, so
// nothing here claims to measure size.
export type OrgKind = 'national' | 'public' | 'assoc' | 'local' | 'univ';

export const ORG_LABEL: Record<OrgKind, string> = {
  national: '국가기관',
  public: '공공기관',
  assoc: '협회·단체',
  local: '지자체',
  univ: '대학',
};

const MINISTRIES = [
  '기획재정부', '재정경제부', '기획예산처', '교육부', '과학기술정보통신부', '과기정통부', '외교부', '통일부', '법무부', '국방부',
  '행정안전부', '행안부', '국가보훈부', '문화체육관광부', '문체부', '농림축산식품부', '농식품부', '산업통상자원부', '산업통상부', '산업부',
  '보건복지부', '기후에너지환경부', '환경부', '고용노동부', '여성가족부', '성평등가족부', '국토교통부', '국토부', '해양수산부', '해수부',
  '중소벤처기업부', '중기부', '인사혁신처', '법제처', '식품의약품안전처', '식약처', '국가데이터처', '지식재산처', '국무조정실', '국무총리실',
  '국세청', '관세청', '조달청', '통계청', '병무청', '방위사업청', '경찰청', '소방청', '국가유산청', '문화재청', '농촌진흥청', '산림청', '특허청',
  '기상청', '질병관리청', '해양경찰청', '재외동포청', '우주항공청', '새만금개발청', '행정중심복합도시건설청', '보훈청',
  '공정거래위원회', '금융위원회', '국민권익위원회', '방송통신위원회', '방송미디어통신위원회', '개인정보보호위원회', '원자력안전위원회',
  '국가인권위원회', '선거관리위원회', '저출산고령사회위원회', '국가교육위원회', '민주평화통일자문회의',
  '대한민국국회', '국회사무처', '국회도서관', '대법원', '헌법재판소', '감사원', '국가정보원', '대검찰청', '육군본부', '해군본부', '공군본부', '해병대사령부',
];
const NATIONAL = new RegExp(MINISTRIES.join('|') + '|^국회$|^(?:대한민국\\s*)?(?:육군|해군|공군|해병대)$|^국립(?!.*(?:대학|병원))');

const UNIV = /대학교|대학원|대학$|산학협력단|캠퍼스타운/;

// Places a name can start with. A body named after one of them serves that place.
const PLACES =
  '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주|' +
  '수원|성남|용인|고양|화성|부천|안산|안양|남양주|평택|의정부|시흥|파주|김포|광명|군포|이천|오산|하남|양주|구리|안성|포천|의왕|여주|동두천|과천|가평|양평|연천|' +
  '춘천|원주|강릉|동해|속초|삼척|태백|홍천|횡성|영월|평창|정선|철원|화천|양구|인제|양양|청주|충주|제천|보은|옥천|영동|증평|진천|괴산|음성|단양|' +
  '천안|공주|보령|아산|서산|논산|계룡|당진|금산|부여|서천|청양|홍성|예산|태안|전주|군산|익산|정읍|남원|김제|완주|진안|무주|장수|임실|순창|고창|부안|' +
  '목포|여수|순천|나주|광양|담양|곡성|구례|고흥|보성|화순|장흥|강진|해남|영암|무안|함평|영광|장성|완도|진도|신안|' +
  '포항|경주|김천|안동|구미|영주|영천|상주|문경|경산|의성|청송|영양|영덕|청도|고령|성주|칠곡|예천|봉화|울진|울릉|' +
  '창원|진주|통영|사천|김해|밀양|거제|양산|의령|함안|창녕|남해|하동|산청|함양|거창|합천|서귀포|' +
  '종로|용산|성동|광진|동대문|중랑|성북|강북|도봉|노원|은평|서대문|마포|양천|강서|구로|금천|영등포|동작|관악|서초|강남|송파|강동|달서|수성|해운대|유성|대덕|미추홀|연수|남동|부평|계양';
const LOCAL = new RegExp(
  `^(?:${PLACES})(?!과학기술원)|교육청|교육지원청|(?:특별자치도|특별자치시|특별시|광역시|특례시)|^[가-힣]{1,4}(?:시|군|구|도)(?:청|의회|보건소)|^[가-힣]{2,3}(?:시|군|구)$`,
);
// Nationwide bodies whose name starts with a place, or that the endings below miss.
const NAMED_PUBLIC = /국민체육진흥공단|한국은행|금융감독원|한국거래소|독립기념관|전쟁기념관|서민금융진흥원|KOTRA|KOICA|코이카|K-?water|코레일|^LH(?![A-Za-z])|^aT(?![A-Za-z])/i;
const PUBLIC = /(?:공사|공단|진흥원|연구원|정보원|개발원|평가원|관리원|교육원|인력공단|정보사회진흥원|보증기금|위원회|재단|원)$/;
const ASSOC = /(?:협회|학회|연합회|연맹|협의회|중앙회|기사회|의사회|변호사회|상공회의소|기념사업회|진흥회|협동조합|한국무역협회|단체총연합회|총연합|총연맹)$/;
const NATIONWIDE = /^(?:한국|대한|국가|국립|국민|국제|중소|소상공인|창업진흥|근로복지|건강보험|예금보험|신용보증|기술보증|도로교통|농업|산림|축산|해양|영화|영상물|언론|전국|독립|사회|환경|에너지|정보통신|소프트웨어|과학|산업|우체국|공무원|사립학교|노사|시청자미디어|농림|식품|주택|교통|우정|문화|콘텐츠|게임|장애인|여성|청년|민주)/;

const RANK: OrgKind[] = ['national', 'public', 'assoc', 'local', 'univ'];

function kindOfOne(raw: string): OrgKind | null {
  const n = raw.replace(/\((?:재|사|주|유|사단법인|재단법인)\)|㈜|재단법인|사단법인|주식회사/g, '').trim();
  if (!n) return null;
  const packed = n.replace(/\s+/g, '');
  // 한국대학교육협의회 is an association of universities, not one of them.
  if (UNIV.test(packed) && !ASSOC.test(packed)) return 'univ';
  if (NATIONAL.test(packed)) return 'national';
  if (NAMED_PUBLIC.test(packed)) return 'public';
  if (LOCAL.test(packed)) return 'local';
  if (ASSOC.test(packed)) return 'assoc';
  // "○○재단" and "○○원" are also private; only names that claim the whole country count.
  if (PUBLIC.test(packed) && NATIONWIDE.test(packed)) return 'public';
  return null;
}

/** The highest kind among the organizers a notice names, or null when none is recognised. */
export function orgKind(organizer: string | null): OrgKind | null {
  if (!organizer) return null;
  const s = organizer.normalize('NFKC');
  // "KOICA (한국국제협력단)": the name in brackets counts as well.
  const inner = [...s.matchAll(/\(([^()]{3,})\)/g)].map((m) => m[1]);
  const names = [...s.replace(/\([^()]{3,}\)/g, ' ').split(/[,/·ㆍ・&;|]|\s(?:및|와|과)\s/), ...inner];
  const kinds = new Set(names.map(kindOfOne));
  return RANK.find((k) => kinds.has(k)) ?? null;
}

const CONTEST = /공모|대회|경진|경연|챌린지|해커톤|콘테스트|어워드|어워즈|전람회|올림피아드|콩쿠르|유니버시아드|디자인\s*페어|contest|challenge|hackathon|award/i;
const NOT_CONTEST = /서포터즈|기자단|홍보대사|봉사단|체험단|평가단|자문단|멘토|스태프|수강생|교육생|운영진/;

/** A contest (not a supporters' group or a class) run by a national body or association. */
export function isInstitutionContest(p: { title: string; organizer: string | null; schoolId: string | null }): boolean {
  if (p.schoolId !== null) return false;
  if (!CONTEST.test(p.title) || NOT_CONTEST.test(p.title)) return false;
  const k = orgKind(p.organizer);
  return k === 'national' || k === 'public' || k === 'assoc';
}
