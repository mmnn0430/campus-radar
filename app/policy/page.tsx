import { listBlockedHosts } from '@/lib/db.ts';
import { NO_AUTOMATION } from '@/lib/policy.ts';
import { excludeSite, includeSite } from '../actions.ts';
import { AdminOnly, Flash, ymd } from '../ui.tsx';
import { isAdmin } from '@/lib/admin.ts';

export const dynamic = 'force-dynamic';

const KEPT = [
  ['모으는 것', '공고 제목, 게시일, 접수 기간, 주최, 원문 주소. 국가기관·협회 대회는 총 상금과 대회 홈페이지 주소도 모아요'],
  ['모으지 않는 것', '공고 본문, 포스터와 이미지, 첨부파일, 작성자 개인정보'],
  ['보여 주는 방법', '제목과 날짜만 보여 주고, 내용은 항상 원문 사이트로 연결해요'],
];
const RULES = [
  ['약관 확인', '자동 수집을 금지하거나 허용 여부가 불분명한 사이트는 모으지 않고, 링크와 직접 등록만 지원해요.'],
  ['robots.txt 준수', '사이트마다 robots.txt를 먼저 읽고, 막아 둔 주소는 가져오지 않아요. 확인이 안 되면 그날은 건너뛰어요.'],
  ['서버 부담 최소화', '같은 사이트에는 1.5초 간격으로 한 번에 하나씩 요청하고, 자동 수집은 한 출처당 6시간에 한 번까지만 해요.'],
  ['접수 기간 확인', '목록에는 남은 날만 나와서, 국가기관·협회 대회는 공고 페이지를 한 번 열어 접수 기간, 총 상금, 홈페이지 주소만 적어 두고, 해마다 열리는 다른 대회는 접수 기간만 적어 둬요. 본문과 포스터는 저장하지 않아요.'],
  ['자기 소개', '요청마다 CampusRadar라는 이름과 프로젝트 주소를 밝혀서, 사이트 운영자가 누가 방문했는지 알 수 있어요.'],
  ['삭제 요청 처리', '사이트 운영자가 요청하면 그 사이트를 수집에서 빼고, 이미 모은 공고도 바로 지워요.'],
];

export default async function PolicyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const blocked = await listBlockedHosts();
  const admin = await isAdmin();
  return (
    <>
      <div className="cover">
        <div className="inner page-head">
          <h1>수집 원칙</h1>
          <p>공고를 쓴 학교와 기관의 권리를 지키기 위해 사실 정보만 모으고, 내용은 언제나 원문으로 보내 드려요.</p>
        </div>
      </div>
      <div className="inner">
        <Flash sp={sp} />
        <section className="block">
          <h2>무엇을 모으나요</h2>
          <table className="plain">
            <tbody>
              {KEPT.map(([k, v]) => (
                <tr key={k}><th scope="row" style={{ width: '9em', borderBottom: '1px solid var(--rule)' }}>{k}</th><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="block">
          <h2>어떻게 모으나요</h2>
          <ul className="sources">
            {RULES.map(([k, v]) => (
              <li key={k}><div><span className="name">{k}</span><div className="meta" style={{ fontSize: 15 }}>{v}</div></div></li>
            ))}
          </ul>
        </section>

        <section className="block">
          <h2>자동으로 모으지 않는 사이트</h2>
          <table className="plain">
            <thead><tr><th>사이트</th><th>이유</th></tr></thead>
            <tbody>
              {NO_AUTOMATION.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.reason}</td></tr>)}
            </tbody>
          </table>
        </section>

        <section className="block">
          <h2>삭제 요청 처리</h2>
          <p className="sub">사이트 운영자는 이 서비스를 운영하는 관리자에게 삭제를 요청할 수 있어요. 관리자가 요청을 받아 아래에 주소를 넣으면 그 사이트의 게시판 연결과 모은 공고가 모두 지워지고, 다시 추가할 수 없게 막혀요.</p>
          <AdminOnly admin={admin} what="수집 제외">
          <form action={excludeSite} className="grid" style={{ maxWidth: 720 }}>
            <div className="fields">
              <label>사이트 주소<input id="ex-host" name="host" required placeholder="예: www.example.ac.kr" /></label>
              <label>사유<input id="ex-reason" name="reason" placeholder="예: 운영자 삭제 요청 (12월 17일 메일)" /></label>
            </div>
            <div><button className="danger">수집에서 빼고 지우기</button></div>
          </form>
          </AdminOnly>
          {blocked.length > 0 && (
            <ul className="sources" style={{ marginTop: 20 }}>
              {blocked.map((b) => (
                <li key={b.host}>
                  <div><span className="name">{b.host}</span><div className="meta">{b.reason}, {ymd(b.createdAt.slice(0, 10))}부터 제외</div></div>
                  {admin && <form action={includeSite}><input type="hidden" name="host" value={b.host} /><button className="small quiet">제외 풀기</button></form>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
