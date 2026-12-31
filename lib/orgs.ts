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
// Public bodies by name. "○○원", "○○재단" and "○○진흥회" are also the names
// private groups take, so those endings alone never make a body public.
const PUBLIC_NAMES = [
  // culture, media, tourism
  '콘텐츠진흥원', '문화정보원', '문화관광연구원', '문화예술교육진흥원', '출판문화산업진흥원', '공예디자인문화진흥원', '저작권위원회', '저작권보호원',
  '언론진흥재단', '시청자미디어재단', '국제방송교류재단', '영화진흥위원회', '영상물등급위원회', '게임물관리위원회', '문화예술위원회', '국악방송',
  '국립박물관문화재단', '태권도진흥재단', '예술의전당', '독립기념관', '전쟁기념관', '국가유산진흥원', '한국문화재재단',
  // digital, science, industry, design
  '디자인진흥원', '인터넷진흥원', '정보통신산업진흥원', '지능정보사회진흥원', '정보화진흥원', '데이터산업진흥원', '방송통신전파진흥원', '지역정보개발원',
  '산업기술진흥원', '산업기술기획평가원', '산업기술시험원', '로봇산업진흥원', '세라믹기술원', '과학창의재단', '연구재단', '과학기술기획평가원',
  '과학기술정보연구원', '표준과학연구원', '전자통신연구원', '생산기술연구원', '기계연구원', '화학연구원', '에너지기술연구원', '항공우주연구원', '원자력연구원',
  '천문연구원', '해양과학기술원', '지질자원연구원', '건설기술연구원', '철도기술연구원', '식품연구원', '생명공학연구원', '한의학연구원', '전기연구원',
  '한국과학기술연구원', '한국원자력안전재단', '한국발명진흥회', '지식재산보호원', '지식재산연구원', '특허정보원', '특허기술진흥원',
  // economy, start-ups, labour, finance
  '창업진흥원', '중소기업기술정보진흥원', '사회적기업진흥원', '고용정보원', '노동연구원', '산업연구원', '개발연구원', '소비자원', '공정거래조정원', '재정정보원',
  '서민금융진흥원', '한국은행', '금융감독원', '한국거래소', '우체국금융개발원', '우편사업진흥원', '석유관리원', '대중소기업농어업협력재단',
  // education, welfare, health, youth
  '장학재단', '교육학술정보원', '교육개발원', '교육과정평가원', '국가평생교육진흥원', '직업능력연구원', '사학진흥재단', '국제교류재단', '보건산업진흥원',
  '보건의료정보원', '건강증진개발원', '건강보험심사평가원', '노인인력개발원', '사회보장정보원', '장애인개발원', '보육진흥원', '아동권리보장원',
  '의약품안전관리원', '청소년활동진흥원', '청소년상담복지개발원', '여성인권진흥원', '양성평등교육진흥원', '건강가정진흥원', '청소년정책연구원', '여성정책연구원', '보건사회연구원',
  // land, environment, farming, sea, safety, law
  '국토연구원', '국토안전관리원', '국토교통과학기술진흥원', '교통연구원', '환경연구원', '환경산업기술원', '기상산업기술원', '국립생태원', '임업진흥원', '산림복지진흥원',
  '수목원정원관리원', '농업기술진흥원', '농림수산식품교육문화정보원', '농촌경제연구원', '축산물품질평가원', '축산환경관리원', '식품안전관리인증원', '식품안전정보원',
  '해양수산개발원', '해양수산과학기술진흥원', '소방산업기술원', '법제연구원', '행정연구원', '통일연구원', '중앙사회서비스원', '대한적십자사',
];
const NAMED_PUBLIC = new RegExp(`^(?:한국)?(?:${PUBLIC_NAMES.join('|')})|KOTRA|KOICA|코이카|K-?water|코레일|^LH(?![A-Za-z])|^aT(?![A-Za-z])`, 'i');
// State corporations: no private group may call itself one of these.
const PUBLIC = /(?:공사|공단|보증기금)$/;
const GROUP = /(?:진흥원|연구원|연구소|정보원|개발원|평가원|교육원|재단|진흥회)$/;
const ASSOC = /(?:협회|학회|연합회|연맹|협의회|중앙회|기사회|의사회|변호사회|상공회의소|기념사업회|협동조합|총연합|총연맹)$/;
const NATIONWIDE = /^(?:한국|대한|국가|국민|전국)/;

const RANK: OrgKind[] = ['national', 'public', 'assoc', 'local', 'univ'];

function kindOfOne(raw: string): OrgKind | null {
  const n = raw.replace(/\((?:재|사|주|유|사단법인|재단법인)\)|㈜|재단법인|사단법인|주식회사/g, '').trim();
  if (!n) return null;
  // "LH 한국토지주택공사", "한국토지주택공사(LH)": the name decides, not the acronym.
  const packed = n.replace(/\s+/g, '').replace(/\([A-Za-z-]{1,8}\)$/, '').replace(/^[A-Za-z-]{2,8}(?=[가-힣]{4})/, '');
  // 한국대학교육협의회 is an association of universities, not one of them.
  if (UNIV.test(packed) && !ASSOC.test(packed)) return 'univ';
  if (NATIONAL.test(packed)) return 'national';
  // National bodies whose full names start with a place.
  if (/국민체육진흥공단$|^인천국제공항공사$/.test(packed)) return 'public';
  if (LOCAL.test(packed)) return 'local';
  if (NAMED_PUBLIC.test(packed)) return 'public';
  if (ASSOC.test(packed)) return 'assoc';
  if (PUBLIC.test(packed)) return 'public';
  // Not a known public body: a nationwide group, if its name says so.
  if (GROUP.test(packed) && NATIONWIDE.test(packed)) return 'assoc';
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
