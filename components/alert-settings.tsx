'use client';

import { useEffect, useState } from 'react';
import { Bell, CalendarPlus, Copy, LoaderCircle } from 'lucide-react';

type Settings = {
  email: string | null;
  enabled: boolean;
  calendarUrl: string;
  mailConfigured: boolean;
  cronConfigured: boolean;
  recent: { seriesKey: string; type: string; targetDate: string; sentAt: string }[];
};

export function AlertSettings({
  signedIn,
  savedCount,
}: {
  signedIn: boolean;
  savedCount: number;
}) {
  const [s, setS] = useState<Settings | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!signedIn) return;
    void (async () => {
      try {
        const r = await fetch('/api/alerts', { cache: 'no-store' });
        const data = (await r.json()) as Settings & { error?: string };
        if (!r.ok) throw new Error(data.error);
        setS(data);
        setEmail(data.email || '');
      } catch (e) {
        setError(e instanceof Error && e.message ? e.message : '알림 설정을 불러오지 못했어요.');
      }
    })();
  }, [signedIn]);
  async function save(enabled: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const r = await fetch('/api/alerts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, email }),
      });
      const data = (await r.json()) as { error?: string; enabled?: boolean };
      if (!r.ok) throw new Error(data.error);
      setS((x) => (x ? { ...x, enabled, email } : x));
      setMessage(enabled ? '이메일 알림을 켰어요.' : '이메일 알림을 껐어요.');
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }
  if (!signedIn)
    return (
      <section className="alert-panel" aria-label="관심 대회 알림">
        <Bell size={19} aria-hidden="true" />
        <div>
          <h2>관심 대회 알림</h2>
          <p>
            로그인하면 대회를 저장하고, 접수 시작·마감 일정을 캘린더(.ics)로 받거나 이메일 알림을 받을 수 있어요.
          </p>
        </div>
        <a className="button" href="/signin-with-chatgpt?return_to=/%23forecast">
          로그인
        </a>
      </section>
    );
  return (
    <section className="alert-panel signed-in" aria-label="관심 대회 알림">
      <Bell size={19} aria-hidden="true" />
      <div className="alert-body">
        <h2>관심 대회 알림 · 저장 {savedCount}개</h2>
        <p>
          카드의 ☆ 관심 저장을 누르면 공식 공지 등록, 접수 시작, 마감 3일 전에 알려드려요. 예상 일정은
          캘린더에 [예상]으로, 공식 일정은 [공식]으로 표시돼요.
        </p>
        <div className="alert-actions">
          <a className="button" href="/api/calendar" download="campus-radar.ics">
            <CalendarPlus size={16} aria-hidden="true" /> 캘린더 파일(.ics) 받기
          </a>
          {s && (
            <button
              type="button"
              className="button"
              onClick={() => {
                void navigator.clipboard?.writeText(s.calendarUrl);
                setMessage('구독 주소를 복사했어요. 캘린더 앱의 "URL로 구독"에 붙여 넣으세요.');
              }}
            >
              <Copy size={16} aria-hidden="true" /> 캘린더 구독 주소 복사
            </button>
          )}
        </div>
        {s ? (
          <form
            className="alert-email"
            onSubmit={(e) => {
              e.preventDefault();
              void save(!s.enabled);
            }}
          >
            <label>
              알림 받을 이메일
              <input
                type="email"
                value={email}
                maxLength={200}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
              />
            </label>
            <button className={'button ' + (s.enabled ? '' : 'primary')} disabled={busy}>
              {busy && <LoaderCircle size={16} className="spin" />}
              {s.enabled ? '이메일 알림 끄기' : '이메일 알림 켜기'}
            </button>
          </form>
        ) : (
          !error && <p className="small-note">알림 설정을 불러오는 중이에요.</p>
        )}
        {s && !s.mailConfigured && (
          <p className="small-note warning-text">
            아직 이메일 발송 설정이 완료되지 않아 알림이 실제로 발송되지 않아요. 설정이 끝나면 켜 둔 알림이 발송돼요. 캘린더 파일은 지금 바로 쓸 수 있어요.
          </p>
        )}
        {message && <p className="small-note" role="status">{message}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </section>
  );
}
