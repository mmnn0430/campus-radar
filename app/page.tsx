'use client';

import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { indexPredictionsByDay } from '@/lib/calendar-index';
import { noticeCategoryView } from '@/lib/notice-filters';
import { SchoolSwitcher } from '@/components/school-switcher';
import { InterestSettings } from '@/components/interest-settings';
import { interestMatches, interestPredictions } from '@/lib/interests';
import {
  defaultSchool,
  getSchool,
  schoolLocation,
  type School,
  type SchoolId,
} from '@/lib/schools';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  Link2,
  List,
  LoaderCircle,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  addMonths,
  DAY,
  iso,
  todayKST,
  type Notice,
  type Prediction,
} from '@/lib/campus';

type SourceStatus = {
  id?: number;
  name: string;
  url: string;
  custom: boolean;
  status: string;
  count: number;
  pages: number;
  succeeded: number;
  earliest: string | null;
  latest: string | null;
};
type Data = {
  schoolId: SchoolId;
  predictions: Prediction[];
  latest: Notice[];
  collected: number;
  updatedAt: string;
  bodiesChecked: number;
  settingsError: boolean;
  analysisYears: { start: number; end: number };
  horizon: { start: string; end: string };
  dedup: {
    suppressedPosted: number;
    duplicateCount: number;
    insufficient: number;
  };
  comparisons: {
    title: string;
    expected: string;
    actual: string;
    errorDays: number;
    url: string | null;
    source: string;
  }[];
  sources: SourceStatus[];
  error?: string;
};
const categories = ['전체', '공모전', '장학금', '교내 프로그램'];
const tone = (kind: string) =>
  kind === '장학금' ? 'blue' : kind === '공모전' ? 'coral' : 'green';
const short = (date: string) => date.slice(5).replace('-', '.');
const long = (date: string) => date.replaceAll('-', '.');
const statusLabels: Record<string, string> = {
  connected: '목록 확인',
  partial: '일부 응답 없음',
  unreadable: '목록 해석 필요',
  error: '응답 없음',
  unsupported: '지원 형식 확인',
};

function External({
  href,
  children,
  className = '',
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <ArrowUpRight size={15} aria-hidden="true" />
      <span className="sr-only"> (새 탭)</span>
    </a>
  );
}
const NO_KEYWORDS: string[] = [];
const ForecastCard = memo(function ForecastCard({
  item,
  today,
  keywords = NO_KEYWORDS,
}: {
  item: Prediction;
  today: string;
  keywords?: string[];
}) {
  const matches = interestMatches(item, keywords);
  const priorYear = Number(item.predicted.slice(0, 4)) - 1;
  const prior = item.history.find(
    (n) => Number(n.date.slice(0, 4)) === priorYear,
  );
  const fallback = item.history.find((n) => n.url);
  const original = prior?.url ? prior : fallback;
  const days = Math.round((+new Date(item.predicted) - +new Date(today)) / DAY);
  return (
    <article className="forecast-card">
      <div className="date-block">
        <span>예상 게시일</span>
        <time dateTime={item.predicted}>{short(item.predicted)}</time>
        <b>{days === 0 ? '오늘' : days + '일 후'}</b>
      </div>
      <div className="forecast-body">
        <div className="meta-row">
          <span className={'badge ' + tone(item.kind)}>{item.kind}</span>
          <span>{item.source}</span>
          <span className="stability">패턴 {item.stability}</span>
        </div>
        <h3>{item.title}</h3>
        <p className="muted">
          예상 범위 ±{item.spread}일 · {item.history.length}개 연도 기록 기준
        </p>
        {matches.length > 0 && (
          <div className="interest-evidence">
            <p>
              {matches
                .map(
                  (match) =>
                    `${match.keyword} · ${match.field === 'title' ? '제목' : '본문'}에서 확인`,
                )
                .join(' / ')}
            </p>
            <p className="interest-excerpt">{matches[0].excerpt}</p>
            {matches[0].url && (
              <External className="text-link" href={matches[0].url}>
                키워드가 확인된 원문
              </External>
            )}
            <span>
              {long(matches[0].date)} 공지 기준 · 직전년도 원문에서 참가 자격과
              제출 자료를 미리 확인해 보세요.
            </span>
          </div>
        )}
        <div className="evidence-row">
          {original ? (
            <External
              className="text-link original-button"
              href={original.url!}
            >
              {original.date.startsWith(String(priorYear))
                ? '직전년도 원문'
                : original.date.slice(0, 4) + '년 원문'}
            </External>
          ) : (
            <span className="muted">원문 주소를 확인하지 못했어요</span>
          )}
          <details>
            <summary>
              예측 근거 {item.history.length}건
              <ChevronRight size={15} aria-hidden="true" />
            </summary>
            <ul className="evidence-list">
              {item.history.map((n, i) => (
                <li key={n.date + i}>
                  <time>{long(n.date)}</time>
                  {n.url ? (
                    <External href={n.url}>{n.title}</External>
                  ) : (
                    <span>{n.title} · 원문 주소 미확인</span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </div>
        {!prior && (
          <p className="small-note">
            {priorYear}년 자료는 수집된 기록에 없습니다. 확인된 연도의 원문을
            제공해요.
          </p>
        )}
      </div>
    </article>
  );
});
export default function Home() {
  const [school, setSchool] = useState(defaultSchool);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const restore = () => {
      setSchool(
        getSchool(new URL(window.location.href).searchParams.get('school')) ||
          defaultSchool,
      );
      setReady(true);
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  function changeSchool(id: SchoolId) {
    const next = getSchool(id);
    if (!next || next.id === school.id) return;
    window.history.pushState(
      null,
      '',
      schoolLocation(window.location.href, id),
    );
    setSchool(next);
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>('.school-switcher')?.focus();
    });
  }
  // Each school has its own request lifecycle and UI state. An old response
  // must never appear underneath a newly selected school's name.
  return (
    <CampusDashboard
      key={school.id}
      school={school}
      ready={ready}
      onSchoolChange={changeSchool}
    />
  );
}
function CampusDashboard({
  school,
  ready,
  onSchoolChange,
}: {
  school: School;
  ready: boolean;
  onSchoolChange: (id: SchoolId) => void;
}) {
  const [data, setData] = useState<Data | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const [kind, setKind] = useState('전체'),
    [query, setQuery] = useState(''),
    [view, setView] = useState<'list' | 'calendar'>('list');
  const [interestKeywords, setInterestKeywords] = useState<string[]>([]);
  const [interestOnly, setInterestOnly] = useState(false);
  const [historyKind, setHistoryKind] = useState('전체');
  const [historyQuery, setHistoryQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const deferredHistoryQuery = useDeferredValue(historyQuery);
  const historySearchRef = useRef<HTMLInputElement>(null);
  const hasHistorySearch = historyQuery.trim().length > 0;
  const historyView = useMemo(
    () =>
      noticeCategoryView(data?.latest || [], historyKind, deferredHistoryQuery),
    [data?.latest, historyKind, deferredHistoryQuery],
  );
  function resetHistoryFilters() {
    setHistoryQuery('');
    setHistoryKind('전체');
    historySearchRef.current?.focus();
  }
  const [month, setMonth] = useState(''),
    [selectedDay, setSelectedDay] = useState('');
  const [dialog, setDialog] = useState(false),
    [name, setName] = useState(''),
    [url, setUrl] = useState(''),
    [formError, setFormError] = useState(''),
    [saving, setSaving] = useState(false);
  const [remove, setRemove] = useState<SourceStatus | null>(null);
  const [activeSection, setActiveSection] = useState('forecast');
  useEffect(() => {
    const update = () => {
      const hash = window.location.hash.slice(1);
      if (hash === 'method') {
        const panel = document.getElementById(
          'method',
        ) as HTMLDetailsElement | null;
        if (panel) {
          panel.open = true;
          panel.scrollIntoView({ behavior: 'smooth' });
        }
        return;
      }
      setActiveSection(
        ['forecast', 'history', 'sources'].includes(hash) ? hash : 'forecast',
      );
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    update();
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  function navigate(
    section: string,
    event: React.MouseEvent<HTMLAnchorElement>,
  ) {
    event.preventDefault();
    if (window.location.hash !== '#' + section)
      window.history.pushState(null, '', '#' + section);
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  const controller = useRef<AbortController | null>(null),
    mounted = useRef(true);
  async function sync(force = true) {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError('');
    const timeout = setTimeout(() => c.abort(), 55000);
    try {
      const response = await fetch(
        '/api/notices?school=' + school.id + (force ? '&refresh=1' : ''),
        { cache: 'no-store', signal: c.signal },
      );
      const result = (await response.json()) as Data;
      if (
        !response.ok ||
        !Array.isArray(result.predictions) ||
        result.schoolId !== school.id
      )
        throw new Error(result.error || '공지 데이터를 불러오지 못했습니다.');
      if (!mounted.current || controller.current !== c) return;
      setData(result);
      setMonth((current) =>
        current &&
        current >= result.horizon.start.slice(0, 7) &&
        current <= result.horizon.end.slice(0, 7)
          ? current
          : result.horizon.start.slice(0, 7),
      );
      setSelectedDay((current) =>
        current >= result.horizon.start && current <= result.horizon.end
          ? current
          : result.horizon.start,
      );
    } catch (e) {
      if (mounted.current && controller.current === c)
        setError(
          e instanceof Error && e.name !== 'AbortError'
            ? e.message
            : '연결 시간이 초과됐습니다. 잠시 후 다시 시도해 주세요.',
        );
    } finally {
      clearTimeout(timeout);
      if (mounted.current && controller.current === c) setBusy(false);
    }
  }
  useEffect(() => {
    if (!ready) return;
    mounted.current = true;
    void sync(false);
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, [ready, school.id]);
  const today = data?.horizon.start || todayKST();
  const end = data?.horizon.end || addMonths(today, 3);
  const relevantPredictions = useMemo(
    () =>
      interestOnly
        ? interestPredictions(data?.predictions || [], interestKeywords)
        : data?.predictions || [],
    [data, interestOnly, interestKeywords],
  );
  const filtered = useMemo(
    () =>
      relevantPredictions.filter(
        (p) =>
          (kind === '전체' || p.kind === kind) &&
          (p.title + p.source)
            .toLowerCase()
            .includes(deferredQuery.trim().toLowerCase()),
      ),
    [relevantPredictions, kind, deferredQuery],
  );
  const first = new Date((month || today.slice(0, 7)) + '-01');
  const gridStart = new Date(+first - first.getUTCDay() * DAY);
  const days = Array.from({ length: 42 }, (_, i) =>
    iso(new Date(+gridStart + i * DAY)),
  );
  const predictionsByDay = useMemo(
    () => indexPredictionsByDay(filtered),
    [filtered],
  );
  const dayItems = predictionsByDay.get(selectedDay) || [];
  const monthItems = filtered.filter((p) => p.predicted.startsWith(month));
  const connected =
    data?.sources.filter(
      (s) => s.status === 'connected' || s.status === 'partial',
    ).length || 0;
  async function saveSource(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const response = await fetch('/api/sources?school=' + school.id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, url }),
      });
      const result = (await response.json()) as { error?: string };
      if (!mounted.current) return;
      if (!response.ok) throw new Error(result.error || '저장하지 못했습니다.');
      setDialog(false);
      setName('');
      setUrl('');
      setMessage('게시판을 저장했습니다. 새 목록을 확인하고 있어요.');
      await sync();
    } catch (e) {
      if (mounted.current)
        setFormError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      if (mounted.current) setSaving(false);
    }
  }
  async function deleteSource() {
    if (!remove) return;
    setSaving(true);
    setFormError('');
    try {
      const response = await fetch(
        '/api/sources?school=' + school.id + '&id=' + remove.id,
        {
          method: 'DELETE',
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!mounted.current) return;
      if (!response.ok) throw new Error(result.error);
      setRemove(null);
      setMessage(
        '추가 게시판 연결을 삭제했습니다. 주소를 다시 추가하면 복구할 수 있어요.',
      );
      await sync();
    } catch (e) {
      if (mounted.current)
        setFormError(e instanceof Error ? e.message : '삭제하지 못했습니다.');
    } finally {
      if (mounted.current) setSaving(false);
    }
  }
  function moveMonth(step: number) {
    const next = addMonths((month || today.slice(0, 7)) + '-01', step).slice(
      0,
      7,
    );
    setMonth(next);
    setSelectedDay(next === today.slice(0, 7) ? today : next + '-01');
  }
  return (
    <>
      <a className="skip-link" href="#forecast">
        예상 공지로 건너뛰기
      </a>
      <header className="topbar">
        <a
          href="#forecast"
          onClick={(e) => navigate('forecast', e)}
          className="brand"
        >
          <span className="brand-icon">
            <Radar size={23} />
          </span>
          캠퍼스<span>레이더</span>
        </a>
        <SchoolSwitcher
          school={school}
          onChange={onSchoolChange}
          disabled={saving || !ready}
        />
        <nav aria-label="주요 메뉴">
          <a
            href="#forecast"
            onClick={(e) => navigate('forecast', e)}
            aria-current={activeSection === 'forecast' ? 'page' : undefined}
          >
            <CalendarDays size={21} aria-hidden="true" />
            <span>예상 일정</span>
          </a>
          <a
            href="#history"
            onClick={(e) => navigate('history', e)}
            aria-current={activeSection === 'history' ? 'page' : undefined}
          >
            <FileText size={21} aria-hidden="true" />
            <span>실제 공지</span>
          </a>
          <a
            href="#sources"
            onClick={(e) => navigate('sources', e)}
            aria-current={activeSection === 'sources' ? 'page' : undefined}
          >
            <Link2 size={21} aria-hidden="true" />
            <span>게시판 관리</span>
          </a>
        </nav>
        <a
          className="help-link"
          href="#method"
          aria-label="예측 방식 안내"
          onClick={() => {
            const panel = document.getElementById(
              'method',
            ) as HTMLDetailsElement | null;
            if (panel) panel.open = true;
          }}
        >
          <CircleHelp size={21} />
          <span>예측 방식 알아보기</span>
        </a>
      </header>
      <main className="workspace">
        <div className="workspace-topline">
          <span>
            내 캠퍼스 <ChevronRight size={14} aria-hidden="true" />{' '}
            {activeSection === 'forecast'
              ? '예상 일정'
              : activeSection === 'history'
                ? '실제 공지'
                : '게시판 관리'}
          </span>
          <time dateTime={today}>{long(today)} 기준</time>
        </div>
        <section className="page-heading">
          <div>
            <h1>
              {activeSection === 'forecast'
                ? '다음 기회, 미리 알아보세요'
                : activeSection === 'history'
                  ? '캠퍼스의 새로운 소식'
                  : '필요한 게시판을 한곳에'}
            </h1>
            <p>
              {activeSection === 'forecast'
                ? '공모전부터 장학금까지, 앞으로 3개월을 준비해요.'
                : activeSection === 'history'
                  ? '실제 공지를 확인하고, 예상 게시일과 비교해 보세요.'
                  : '연결한 게시판의 공지를 모아 다음 일정을 예측해요.'}
            </p>
          </div>
          <button
            className="button primary"
            onClick={() => void sync()}
            disabled={busy}
          >
            <RefreshCw size={17} className={busy ? 'spin' : ''} />
            {busy ? '공지 확인 중' : '새로 확인'}
          </button>
        </section>
        <div className="sync-line" aria-live="polite">
          <span
            className={
              'status-dot ' + (error ? 'warning' : busy ? 'pending' : '')
            }
          />
          {busy
            ? '공개 게시판과 원문을 확인하고 있어요. 최대 40초 정도 걸릴 수 있습니다.'
            : data
              ? '마지막 수집 ' +
                new Date(data.updatedAt).toLocaleString('ko-KR', {
                  timeZone: 'Asia/Seoul',
                  month: 'long',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                }) +
                ' · 한국 시간 기준'
              : '아직 수집한 데이터가 없습니다.'}
        </div>
        {school.id === 'pnu' && (
          <p className="small-note school-demo-note">
            부산대학교 데모 · 공식 홈페이지와 기계공학부의 학부·대학원·장학·홍보
            공지를 함께 분석합니다. 학과 공지는 해당 학과 대상일 수 있으니
            원문의 지원 자격을 확인하세요.
          </p>
        )}
        {error && (
          <div className="notice warning-notice" role="alert">
            <strong>{error}</strong>
            <p>
              {data
                ? '아래는 마지막으로 성공한 수집 결과입니다. 최신 공지가 누락될 수 있어요.'
                : '연결 실패를 “예상 공지 없음”으로 표시하지 않습니다. 다시 확인해 주세요.'}
            </p>
          </div>
        )}
        {data &&
          !busy &&
          data.sources.some((s) => s.status !== 'connected') && (
            <div className="notice warning-notice">
              <strong>일부 게시판 자료가 누락될 수 있어요.</strong>
              <p>
                예측은 읽을 수 있었던 자료를 기준으로 합니다.{' '}
                <a className="text-link" href="#sources">
                  게시판별 상태 확인 →
                </a>
              </p>
            </div>
          )}
        {message && (
          <div className="notice success-notice" role="status">
            <Check size={18} />
            <span>{message}</span>
            <button
              className="icon-button"
              aria-label="알림 닫기"
              onClick={() => setMessage('')}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className="stats" hidden={activeSection !== 'forecast'}>
          <div className="stat-card featured-stat">
            <span className="stat-label">
              <span className="stat-icon blue">
                <CalendarDays size={19} aria-hidden="true" />
              </span>
              {interestOnly ? '관심 분야 예상 공지' : '다가오는 예상 공지'}
            </span>
            <strong>
              {data ? relevantPredictions.length : '—'}
              <small>건</small>
            </strong>
            <p>
              {long(today)} – {long(end)}
            </p>
          </div>
          <div className="stat-card">
            <span className="stat-label">
              <span className="stat-icon neutral">
                <FileText size={19} aria-hidden="true" />
              </span>
              분석한 최근 공지
            </span>
            <strong>
              {data ? data.collected.toLocaleString() : '—'}
              <small>건</small>
            </strong>
            <p>
              {data
                ? data.analysisYears.start + '–' + data.analysisYears.end
                : '최근 3개년'}{' '}
              · 수집된 기록 기준
            </p>
          </div>
          <div className="stat-card">
            <span className="stat-label">
              <span className="stat-icon green">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              이미 올라온 공지
            </span>
            <strong>
              {data ? data.dedup.suppressedPosted : '—'}
              <small>개 패턴</small>
            </strong>
            <p>예측에서 제외한 반복 패턴</p>
          </div>
          <a href="#sources" className="stat-link stat-card">
            <span className="stat-label">
              <span className="stat-icon neutral">
                <Link2 size={19} aria-hidden="true" />
              </span>
              연결된 게시판 <ChevronRight size={16} />
            </span>
            <strong>
              {data ? connected : '—'}
              <small>/ {data?.sources.length || '—'}</small>
            </strong>
            <p>연결 상태와 수집 범위 확인</p>
          </a>
        </div>
        <section
          id="forecast"
          className="section view-section"
          hidden={activeSection !== 'forecast'}
          aria-label="예상 일정"
        >
          <InterestSettings
            school={school}
            ready={ready}
            keywords={interestKeywords}
            enabled={interestOnly}
            onKeywordsChange={setInterestKeywords}
            onEnabledChange={setInterestOnly}
          />
          <div className="section-heading">
            <div>
              <h2>
                {interestOnly
                  ? '내 관심 분야의 예상 공지'
                  : '다가오는 예상 공지'}
              </h2>
              <p>가까운 날짜순이에요. 예상 게시일은 확정 일정이 아니에요.</p>
            </div>
            <div className="segmented" aria-label="보기 방식">
              <button
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
              >
                <List size={17} />
                목록
              </button>
              <button
                aria-pressed={view === 'calendar'}
                onClick={() => setView('calendar')}
              >
                <CalendarDays size={17} />
                월간 달력
              </button>
            </div>
          </div>
          <div className="toolbar">
            <div className="filters" aria-label="공지 종류">
              {categories.map((c) => (
                <button
                  key={c}
                  aria-pressed={kind === c}
                  onClick={() => setKind(c)}
                >
                  {c}
                  <span>
                    {data
                      ? relevantPredictions.filter(
                          (p) => c === '전체' || p.kind === c,
                        ).length
                      : '—'}
                  </span>
                </button>
              ))}
            </div>
            <label className="search">
              <Search size={18} />
              <span className="sr-only">공지 제목 또는 게시판 검색</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="공지 제목, 게시판 검색"
              />
              {query && (
                <button onClick={() => setQuery('')} aria-label="검색어 지우기">
                  <X size={16} />
                </button>
              )}
            </label>
          </div>
          {!data ? (
            <div className="empty-state" role="status">
              {busy ? (
                <LoaderCircle size={30} className="spin" />
              ) : (
                <Link2 size={30} />
              )}
              <h3>
                {busy
                  ? '실제 공지 기록을 불러오는 중이에요'
                  : '게시판 연결을 확인해 주세요'}
              </h3>
              <p>
                {busy
                  ? '제목·게시일·원문 주소를 확인한 뒤 예측합니다.'
                  : '상단의 새로 확인 버튼으로 다시 시도할 수 있습니다.'}
              </p>
            </div>
          ) : (
            <>
              <div className="forecast-caption">
                <span>
                  {view === 'calendar' ? monthItems.length : filtered.length}건
                  {view === 'calendar' ? ' · 선택한 달' : ' · 날짜순'}
                </span>
                <span>
                  <ShieldCheck size={15} />
                  2개 이상 연도의 반복 기록만 예측
                </span>
              </div>
              {view === 'calendar' ? (
                <div className="calendar-layout">
                  <div className="calendar-panel">
                    <div className="calendar-heading">
                      <h3>{month.replace('-', '년 ')}월</h3>
                      <div>
                        <button
                          className="text-button"
                          onClick={() => {
                            setMonth(today.slice(0, 7));
                            setSelectedDay(today);
                          }}
                        >
                          오늘
                        </button>
                        <button
                          className="icon-button"
                          aria-label="이전 달"
                          disabled={month <= today.slice(0, 7)}
                          onClick={() => moveMonth(-1)}
                        >
                          <ChevronLeft size={20} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label="다음 달"
                          disabled={month >= end.slice(0, 7)}
                          onClick={() => moveMonth(1)}
                        >
                          <ChevronRight size={20} />
                        </button>
                      </div>
                    </div>
                    <div className="calendar-week" aria-hidden="true">
                      {['일', '월', '화', '수', '목', '금', '토'].map((w) => (
                        <span key={w}>{w}</span>
                      ))}
                    </div>
                    <div className="calendar-grid">
                      {days.map((d) => {
                        const list = predictionsByDay.get(d) || [],
                          disabled =
                            d < today || d > end || !d.startsWith(month);
                        return (
                          <button
                            key={d}
                            className={
                              (d === selectedDay ? 'chosen ' : '') +
                              (d === today ? 'today ' : '') +
                              (!d.startsWith(month) ? 'outside' : '')
                            }
                            disabled={disabled}
                            onClick={() => setSelectedDay(d)}
                            aria-pressed={d === selectedDay}
                            aria-label={
                              long(d) + ', 예상 공지 ' + list.length + '건'
                            }
                          >
                            <time dateTime={d}>{Number(d.slice(8))}</time>
                            {list.slice(0, 2).map((p) => (
                              <span
                                className={'calendar-event ' + tone(p.kind)}
                                key={p.id}
                              >
                                {p.title}
                              </span>
                            ))}
                            {list.length > 2 && (
                              <small>+{list.length - 2}건</small>
                            )}
                            {list.length > 0 && <i className="calendar-dot" />}
                          </button>
                        );
                      })}
                    </div>
                    <p className="small-note">
                      예상 기준일을 표시합니다. 날짜를 선택하면 오른쪽/아래에서
                      원문과 예측 근거를 볼 수 있어요.
                    </p>
                  </div>
                  <aside className="day-panel">
                    <h3>
                      {long(selectedDay)} <span>{dayItems.length}건</span>
                    </h3>
                    {dayItems.length ? (
                      dayItems.map((p) => (
                        <ForecastCard
                          key={p.id}
                          item={p}
                          today={today}
                          keywords={
                            interestOnly ? interestKeywords : NO_KEYWORDS
                          }
                        />
                      ))
                    ) : (
                      <div className="day-empty">
                        <CalendarDays size={28} />
                        <p>이 날짜에는 예상 공지가 없어요.</p>
                        <span>다른 날짜를 선택해 보세요.</span>
                      </div>
                    )}
                  </aside>
                </div>
              ) : filtered.length ? (
                <div className="forecast-list">
                  {filtered.map((p) => (
                    <ForecastCard
                      key={p.id}
                      item={p}
                      today={today}
                      keywords={interestOnly ? interestKeywords : NO_KEYWORDS}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <CalendarDays size={32} />
                  <h3>
                    {interestOnly && !relevantPredictions.length
                      ? '관심 분야의 예상 근거가 아직 충분하지 않아요'
                      : data.predictions.length
                        ? '검색 조건에 맞는 공지가 없어요'
                        : '현재 근거가 충분한 예상 공지가 없어요'}
                  </h3>
                  <p>
                    {interestOnly && !relevantPredictions.length
                      ? '연결된 게시판에서 키워드가 맞고 반복 기록이 충분한 활동만 보여드려요. 이미 공지된 활동은 제외하며, 임의의 날짜를 만들지 않아요.'
                      : data.predictions.length
                        ? '검색어를 바꾸거나 전체 분류를 선택해 보세요.'
                        : '이미 게시된 공지는 제외합니다. 반복 자료가 부족하면 임의의 날짜를 만들지 않아요.'}
                  </p>
                  {(query || kind !== '전체' || interestOnly) && (
                    <button
                      className="button"
                      onClick={() => {
                        setQuery('');
                        setKind('전체');
                        setInterestOnly(false);
                      }}
                    >
                      전체 예상 공지 보기
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </section>
        <section
          id="history"
          className="section view-section"
          hidden={activeSection !== 'history'}
          aria-label="실제 공지"
        >
          <div className="section-heading">
            <div>
              <h2>실제로 올라온 공지</h2>
              <p id="history-search-hint">
                선택한 학교의 최근 공지 최대 100건에서 제목·게시판명으로
                검색해요. 제목을 누르면 원문을 확인할 수 있어요.
              </p>
            </div>
            <span className="section-label">최신순</span>
          </div>
          <div className="history-controls">
            <form
              className="search history-search"
              role="search"
              aria-label="실제 공지 검색"
              onSubmit={(event) => event.preventDefault()}
            >
              <Search size={20} aria-hidden="true" />
              <label className="sr-only" htmlFor="history-search">
                실제 공지 제목 또는 게시판명 검색
              </label>
              <input
                ref={historySearchRef}
                id="history-search"
                type="search"
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                placeholder="공지 제목이나 게시판명을 검색해 보세요"
                aria-describedby="history-search-hint"
                aria-controls="actual-notice-list"
                autoComplete="off"
                maxLength={100}
              />
              {historyQuery && (
                <button
                  type="button"
                  aria-label="실제 공지 검색어 지우기"
                  onClick={() => {
                    setHistoryQuery('');
                    historySearchRef.current?.focus();
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </form>
            <div
              className="filters"
              role="group"
              aria-label="실제 공지 카테고리"
            >
              {categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  aria-pressed={historyKind === category}
                  aria-controls="actual-notice-list"
                  onClick={() => setHistoryKind(category)}
                >
                  {category}
                  <span>{data ? historyView.counts[category] || 0 : '—'}</span>
                </button>
              ))}
            </div>
            <div className="history-result-bar">
              <p
                className="history-result-count"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {data
                  ? `${hasHistorySearch ? '검색 결과 · ' : ''}${historyKind} ${historyView.notices.length}건 · 최신순`
                  : busy
                    ? '공지 목록을 불러오는 중이에요'
                    : '공지 목록을 확인하지 못했어요'}
              </p>
              {(historyQuery || historyKind !== '전체') && (
                <button
                  className="history-reset"
                  type="button"
                  onClick={resetHistoryFilters}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  검색·필터 초기화
                </button>
              )}
            </div>
          </div>
          <div
            id="actual-notice-list"
            className="actual-list"
            aria-busy={busy || historyQuery !== deferredHistoryQuery}
          >
            {historyView.notices.length ? (
              historyView.notices.map((n, i) => (
                <article key={(n.url || n.title) + i}>
                  <time>{long(n.date)}</time>
                  <div>
                    <span className={'badge ' + tone(n.kind)}>{n.kind}</span>
                    {n.url ? (
                      <External href={n.url}>{n.title}</External>
                    ) : (
                      <h3>{n.title}</h3>
                    )}
                    <p>
                      {n.source}
                      {!n.url && ' · 원문 주소 미확인'}
                    </p>
                  </div>
                </article>
              ))
            ) : (
              <div className="history-empty">
                {hasHistorySearch ? (
                  <Search size={28} aria-hidden="true" />
                ) : (
                  <FileText size={28} aria-hidden="true" />
                )}
                <p>
                  {busy
                    ? '공지 목록을 불러오고 있습니다.'
                    : !data
                      ? '공지 목록을 불러오지 못했어요. 새로 확인해 주세요.'
                      : hasHistorySearch
                        ? '일치하는 공지가 없어요. 다른 검색어를 입력하거나 카테고리를 바꿔 보세요.'
                        : historyKind === '전체'
                          ? '확인된 공지가 없습니다.'
                          : `최근 수집한 공지 중 ${historyKind} 공지가 없어요.`}
                </p>
                {data && (hasHistorySearch || historyKind !== '전체') && (
                  <button
                    className="button"
                    type="button"
                    onClick={resetHistoryFilters}
                  >
                    검색·필터 지우고 전체 보기
                  </button>
                )}
              </div>
            )}
          </div>
          <details className="comparison">
            <summary>
              전체 카테고리 · 예측과 실제 게시일 비교{' '}
              <span>{data?.comparisons.length || 0}건</span>
            </summary>
            <p className="muted">
              이전 연도 기록만으로 올해 날짜를 다시 계산한 참고용 비교입니다.
              당시 저장해 둔 예측이나 검증된 정확도가 아닙니다.
            </p>
            {data?.comparisons.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>공지</th>
                      <th>재계산 예상일</th>
                      <th>실제 게시일</th>
                      <th>차이</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.comparisons.map((c, i) => (
                      <tr key={i}>
                        <td>
                          {c.url ? (
                            <External href={c.url}>{c.title}</External>
                          ) : (
                            c.title
                          )}
                          <small>{c.source}</small>
                        </td>
                        <td>{long(c.expected)}</td>
                        <td>{long(c.actual)}</td>
                        <td>
                          <span
                            className={
                              'delta ' +
                              (Math.abs(c.errorDays) <= 7 ? 'green' : 'coral')
                            }
                          >
                            {c.errorDays > 0 ? '+' : ''}
                            {c.errorDays}일
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="panel-placeholder">
                이전 2개 연도와 올해 실제 게시글이 함께 확인되면 비교할 수
                있어요.
              </p>
            )}
          </details>
        </section>
        <section
          id="sources"
          className="section view-section"
          hidden={activeSection !== 'sources'}
          aria-label="게시판 관리"
        >
          <div className="section-heading">
            <div>
              <h2>게시판 연결</h2>
              <p>응답 여부와 실제 수집 범위를 구분해서 보여드려요.</p>
            </div>
            <button
              className="button"
              disabled={busy}
              onClick={() => {
                setFormError('');
                setDialog(true);
              }}
            >
              <Plus size={17} />
              게시판 추가
            </button>
          </div>
          {data?.settingsError && (
            <p className="notice warning-notice">
              저장한 게시판 설정을 읽지 못했습니다. 현재 기본 게시판만
              표시합니다.
            </p>
          )}
          <div className="source-grid">
            {data?.sources.map((s, i) => (
              <article className="source-card" key={s.id || 'default' + i}>
                {s.url.startsWith('http:') && (
                  <p className="small-note">
                    HTTP 공개 게시판 · 로그인 정보는 사용하지 않아요.
                  </p>
                )}
                <div className="source-top">
                  <Link2 size={18} />
                  <h3>{s.name}</h3>
                  <span
                    className={
                      'connection ' +
                      (s.status === 'connected' ? 'green' : 'coral')
                    }
                  >
                    {statusLabels[s.status]}
                  </span>
                </div>
                <p>
                  {s.count}건 · 목록 {s.succeeded}/{s.pages}페이지 응답
                </p>
                <p className="small-note">
                  {s.earliest
                    ? long(s.earliest) + ' – ' + long(s.latest!)
                    : '분석 대상 공지 미확인'}
                </p>
                <div className="source-bottom">
                  <External href={s.url}>게시판 열기</External>
                  {s.custom ? (
                    <button
                      disabled={busy}
                      className="danger-link"
                      onClick={() => {
                        setFormError('');
                        setRemove(s);
                      }}
                    >
                      <Trash2 size={14} />
                      연결 삭제
                    </button>
                  ) : (
                    <span>기본 연결</span>
                  )}
                </div>
              </article>
            ))}
            <article className="source-card login-card">
              <div className="source-top">
                <ShieldCheck size={18} />
                <h3>KNU ON 학생공지</h3>
                <span className="connection neutral">로그인 필요</span>
              </div>
              <p>로그인이 필요한 자료는 자동 수집하지 않아요.</p>
              <div className="source-bottom">
                <External href="https://on.knu.ac.kr/portal/default/gnb/right/informationSquare/stu_816.page">
                  로그인 후 직접 확인
                </External>
              </div>
            </article>
          </div>
          <p className="source-note">
            전체 게시판을 빠짐없이 수집한 결과는 아닙니다. 일부 페이지를 표본
            수집하며, 원문 본문은 이번 수집에서 {data?.bodiesChecked || 0}건
            확인했습니다. 미수집·삭제·로그인 공지는 비교에 포함되지 않을 수
            있어요.
          </p>
        </section>
        <details id="method" className="method">
          <summary>
            <CircleHelp size={19} aria-hidden="true" />
            <span>이 날짜는 어떻게 예상했나요?</span>
            <ChevronRight size={19} aria-hidden="true" />
          </summary>
          <div className="method-content">
            <div>
              <p className="eyebrow">예측을 읽는 방법</p>
              <h2>
                날짜는 참고하고,
                <br />
                신청은 원문에서 확인하세요.
              </h2>
            </div>
            <div className="method-items">
              <article>
                <b>01</b>
                <h3>최근 3개년만 분석</h3>
                <p>
                  한국 시간 기준 올해와 직전 2개 연도 기록을 사용합니다. 오래된
                  공지와 미래 게시일은 제외해요.
                </p>
              </article>
              <article>
                <b>02</b>
                <h3>이미 올라온 공지는 제외</h3>
                <p>
                  제목과 확인 가능한 본문을 비교합니다. 학기·차수가 다른 공고는
                  구분하며, 수집된 기록 안에서 중복을 판단해요.
                </p>
              </article>
              <article>
                <b>03</b>
                <h3>근거가 있을 때만 예측</h3>
                <p>
                  2개 이상 연도의 게시일로 향후 3개월을 예상합니다. 패턴
                  안정도는 날짜의 변동 정도이지, 게시 확률이 아닙니다.
                </p>
              </article>
            </div>
          </div>
        </details>
        <footer>
          <span className="footer-brand">캠퍼스레이더</span>
          <p>각 대학의 공식 서비스가 아닌 공지 일정 참고 도구입니다.</p>
          <a href="#forecast">예상 일정으로 ↑</a>
        </footer>
      </main>
      <Dialog
        open={dialog}
        onOpenChange={(open) => {
          if (!saving) setDialog(open);
        }}
      >
        <DialogContent className="source-dialog" showCloseButton={false}>
          <div className="dialog-heading">
            <DialogTitle>게시판 연결 추가</DialogTitle>
            <DialogClose
              className="icon-button"
              disabled={saving}
              aria-label="닫기"
            >
              <X size={20} />
            </DialogClose>
          </div>
          <DialogDescription>
            {school.boardHelp}를 입력해 주세요. 연결 정보는 학교별로 서버에
            저장됩니다.
          </DialogDescription>
          <form onSubmit={saveSource}>
            <label>
              게시판 이름
              <input
                required
                minLength={2}
                maxLength={50}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 우리 학부 공지"
              />
            </label>
            <label>
              공개 목록 주소
              <input
                required
                type="url"
                maxLength={1000}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
              />
            </label>
            <p className="small-note">
              임의 사이트·로그인 게시판은 현재 지원하지 않습니다. 기본 게시판을
              중복 추가할 수 없어요.
            </p>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <button disabled={saving} className="button primary full-width">
              {saving ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Plus size={17} />
              )}
              {saving ? '목록 확인 중' : '연결 확인 후 저장'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!open && !saving) setRemove(null);
        }}
      >
        <DialogContent className="source-dialog" showCloseButton={false}>
          <DialogTitle>게시판 연결을 삭제할까요?</DialogTitle>
          <DialogDescription>
            “{remove?.name}”을 앞으로 수집하지 않습니다. 학교의 원본 게시글은
            삭제되지 않으며, 같은 주소를 다시 추가할 수 있어요.
          </DialogDescription>
          {formError && (
            <p role="alert" className="form-error">
              {formError}
            </p>
          )}
          <div className="dialog-actions">
            <DialogClose className="button" disabled={saving}>
              취소
            </DialogClose>
            <button
              className="button danger"
              disabled={saving}
              onClick={() => void deleteSource()}
            >
              {saving ? '처리 중' : '연결 삭제'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
