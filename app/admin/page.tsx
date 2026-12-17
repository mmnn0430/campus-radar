import { adminConfigured, isAdmin } from '@/lib/admin.ts';
import { adminLogIn, adminLogOut } from '../actions.ts';
import { Flash } from '../ui.tsx';
import { SourceList } from '../boards.tsx';
import { personalSources } from '@/lib/db.ts';
import { PERSONAL } from '@/lib/policy.ts';

export const dynamic = 'force-dynamic';
// Reading a board's pages takes up to about 40 seconds.
export const maxDuration = 60;

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const admin = await isAdmin();
  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>관리자</h1>
          <p>공고 등록, 수집 제외, 모두가 보는 게시판은 관리자가 맡아요. 학생들은 로그인 없이 일정을 보고, 자기 게시판을 연결하고, 알림을 구독해요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />
        <section className="block" style={{ maxWidth: 520 }}>
          {!adminConfigured() && (
            <p className="blank" style={{ marginBottom: 16 }}>
              아직 관리자 비밀번호가 없어요. 호스팅 설정의 환경 변수에 <b>ADMIN_PASSWORD</b>를 추가해 주세요.
              {process.env.NODE_ENV !== 'production' && ' 지금은 개발 모드라서 누구나 관리자예요.'}
            </p>
          )}
          {admin ? (
            <form action={adminLogOut} className="grid">
              <p className="hint">관리자로 로그인되어 있어요.</p>
              <div><button className="line">로그아웃</button></div>
            </form>
          ) : (
            adminConfigured() && (
              <form action={adminLogIn} className="grid">
                <label>비밀번호<input type="password" name="password" required autoComplete="current-password" /></label>
                <div><button>로그인</button></div>
              </form>
            )
          )}
        </section>
        {admin && <Personal />}
      </div>
    </>
  );
}

async function Personal() {
  const list = await personalSources();
  return (
    <section className="block">
      <h2>학생들이 연결한 게시판</h2>
      <p className="sub">
        학생이 자기만 보려고 연결한 게시판이에요. 쓸 만한 게시판은 "모두에게 열기"를 누르면 같은 학교 학생 모두에게 공고가 보여요.
        지금 {list.length}개, 사이트 전체에서 {PERSONAL.total}개까지 받아요.
      </p>
      <SourceList sources={list} from="/admin" admin />
    </section>
  );
}
