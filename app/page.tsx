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
import { ContestCardView } from '@/components/contest-card';
import { AlertSettings } from '@/components/alert-settings';
import type { ContestCard } from '@/lib/contest-forecast';
import { KINDS } from '@/lib/classify';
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
type LatestNotice = Notice & {
  external?: boolean;
  organizer?: string | null;
  restriction?: string | null;
  applyStart?: string | null;
  applyEnd?: string | null;
  applyUrl?: string | null;
  applyStatus?: string;
};
type Me = {
  signedIn: boolean;
  email: string | null;
  admin: boolean;
  adminConfigured: boolean;
  mailConfigured: boolean;
  cronConfigured: boolean;
};
type Data = {
  schoolId: SchoolId;
  predictions: Prediction[];
  latest: LatestNotice[];
  contestCards: ContestCard[];
  contestStats: {
    series: number;
    official: number;
    forecast: number;
    excludedIrregular: number;
    insufficient: number;
    stored: number;
    open: number;
    upcoming: number;
    external: number;
    fromBoards: number;
    overrides: number;
  };
  backtest: {
    contests: {
      field: string;
      count: number;
      withinWindow: number;
      medianAbsErrorDays: number | null;
      maxAbsErrorDays: number | null;
    }[];
  };
  bySource: Record<string, number>;
  kindCounts: Record<string, number>;
  sourceRuns: {
    source: string;
    started_at: string;
    ok: number;
    listed: number;
    saved: number;
    details: number;
    error: string | null;
  }[];
  externalCounts: { source: string; kind: string; n: number; open: number }[];
  contestsError: string | null;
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
const CONTEST = '공모전·대회';
// Contests first; other kinds are one tap away.
const categories = [CONTEST, '교내 선발', '장학금', '교내 프로그램', '전체'];
const historyCategories = [
  CONTEST,
  '교내 선발',
  '장학금',
  '교내 프로그램',
  '학술행사',
  '연구 참여',
  '결과·안내',
  '검토 필요',
  '전체',
];
const tone = (kind: string) =>
  kind === '장학금'
    ? 'blue'
    : kind === CONTEST
      ? 'coral'
      : kind === '교내 프로그램' || kind === '교내 선발'
        ? 'green'
        : 'neutral';
type Item =
  | { type: 'contest'; id: string; date: string; card: ContestCard }
  | { type: 'board'; id: string; date: string; pred: Prediction };
const kindOf = (i: Item) => (i.type === 'contest' ? CONTEST : i.pred.kind);
const textOf = (i: Item) =>
  i.type === 'contest'
    ? `${i.card.title} ${i.card.organizer || ''} ${i.card.fields || ''} ${i.card.sources.map((s) => s.name).join(' ')}`
    : i.pred.title + i.pred.source;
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
        <span>{item.window?.center ? '예상 게시일' : '게시 시작 예상'}</span>
        <time dateTime={item.predicted}>{short(item.predicted)}</time>
        <b>{days <= 0 ? '곧' : days + '일 후'}</b>
      </div>
      <div className="forecast-body">
        <div className="meta-row">
          <span className={'badge ' + tone(item.kind)}>{item.kind}</span>
          <span>{item.source}</span>
          <span className="stability">{item.stability}</span>
        </div>
        <h3>{item.title}</h3>
        <p className="muted">
          {item.window?.text ||
            `${item.history.length}개 연도 기록 기준`}
          {' · '}
          {item.history
            .map((n) => n.date.slice(0, 4))
            .reverse()
            .join('·')}
          년 게시
        </p>
        {item.notes?.map((n) => (
          <p className="small-note warning-text" key={n}>
            {n}
          </p>
        ))}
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
  const [kind, setKind] = useState(CONTEST),
    [query, setQuery] = useState(''),
    [view, setView] = useState<'list' | 'calendar'>('list');
  const [interestKeywords, setInterestKeywords] = useState<string[]>([]);
  const [interestOnly, setInterestOnly] = useState(false);
  const [historyKind, setHistoryKind] = useState(CONTEST);
  const [me, setMe] = useState<Me | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [overrideBusy, setOverrideBusy] = useState('');
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch('/api/me', { cache: 'no-store' });
        const m = (await r.json()) as Me;
        setMe(m);
        if (m.signedIn) {
          const sr = await fetch('/api/saved', { cache: 'no-store' });
          const sd = (await sr.json()) as { saved?: { seriesKey: string }[] };
          if (sr.ok && sd.saved)
            setSaved(new Set(sd.saved.map((x) => x.seriesKey)));
        }
      } catch {
        setMe({
          signedIn: false,
          email: null,
          admin: false,
          adminConfigured: false,
          mailConfigured: false,
          cronConfigured: false,
        });
      }
    })();
  }, []);
  async function toggleSave(card: ContestCard) {
    if (!me?.signedIn) {
      window.location.href = '/signin-with-chatgpt?return_to=/%23forecast';
      return;
    }
    const was = saved.has(card.seriesKey);
    setSaved((x) => {
      const n = new Set(x);
      if (was) n.delete(card.seriesKey);
      else n.add(card.seriesKey);
      return n;
    });
    try {
      const r = await fetch(
        '/api/saved' +
          (was ? '?seriesKey=' + encodeURIComponent(card.seriesKey) : ''),
        was
          ? { method: 'DELETE' }
          : {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ seriesKey: card.seriesKey, title: card.title }),
            },
      );
      if (!r.ok) throw new Error(((await r.json()) as { error?: string }).error);
      setMessage(was ? '관심 대회에서 뺐어요.' : '관심 대회로 저장했어요. 일정이 확인되면 알려드려요.');
    } catch (e) {
      setSaved((x) => {
        const n = new Set(x);
        if (was) n.add(card.seriesKey);
        else n.delete(card.seriesKey);
        return n;
      });
      setError(e instanceof Error && e.message ? e.message : '저장하지 못했어요.');
    }
  }
  async function overrideKind(n: LatestNotice, nextKind: string) {
    setOverrideBusy(n.url || n.title);
    try {
      const r = await fetch('/api/classify', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: n.url, title: n.title, date: n.date, kind: nextKind }),
      });
      const result = (await r.json()) as { error?: string };
      if (!r.ok) throw new Error(result.error);
      setData((d) =>
        d
          ? {
              ...d,
              latest: d.latest.map((x) =>
                x === n ? { ...x, kind: nextKind as Notice['kind'], overridden: true } : x,
              ),
            }
          : d,
      );
      setMessage('분류를 수정했어요. 다시 수집해도 이 분류가 유지돼요.');
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '분류를 수정하지 못했어요.');
    } finally {
      setOverrideBusy('');
    }
  }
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
  const [contestDialog, setContestDialog] = useState(false);
  const [contestForm, setContestForm] = useState({
    title: '',
    organizer: '',
    url: '',
    applyUrl: '',
    postedAt: '',
    applyStart: '',
    applyEnd: '',
    eligibility: '',
    official: true,
  });
  async function saveContest(event: { preventDefault(): void }) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const r = await fetch('/api/contests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contestForm),
      });
      const result = (await r.json()) as { error?: string };
      if (!r.ok) throw new Error(result.error || '저장하지 못했어요.');
      setContestDialog(false);
      setContestForm({
        title: '',
        organizer: '',
        url: '',
        applyUrl: '',
        postedAt: '',
        applyStart: '',
        applyEnd: '',
        eligibility: '',
        official: true,
      });
      setMessage('공식 공고를 등록했어요. 같은 대회의 예상 카드가 공식 일정으로 바뀌어요.');
      await sync();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  }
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
      // Boards failed but external contests loaded: keep the data, warn.
      if (result.error) setError(result.error);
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
  // Contest cards (official schedules and application forecasts) and board
  // posting forecasts share one list, ordered by date.
  const relevantPredictions = useMemo<Item[]>(() => {
    const board = interestOnly
      ? interestPredictions(data?.predictions || [], interestKeywords)
      : data?.predictions || [];
    const lower = interestKeywords.map((k) => k.toLowerCase());
    const contests = (data?.contestCards || []).filter(
      (c) =>
        !interestOnly ||
        lower.some((k) =>
          `${c.title} ${c.organizer || ''} ${c.fields || ''}`
            .toLowerCase()
            .includes(k),
        ),
    );
    return [
      ...contests.map((card) => ({
        type: 'contest' as const,
        id: card.id,
        date: card.sortDate,
        card,
      })),
      ...board.map((pred) => ({
        type: 'board' as const,
        id: pred.id,
        date: pred.predicted,
        pred,
      })),
    ];
  }, [data, interestOnly, interestKeywords]);
  const filtered = useMemo(
    () =>
      relevantPredictions
        .filter(
          (p) =>
            (kind === '전체' || kindOf(p) === kind) &&
            textOf(p).toLowerCase().includes(deferredQuery.trim().toLowerCase()),
        )
        .sort((a, b) =>
          a.type === 'contest' && b.type === 'contest'
            ? 0
            : a.date.localeCompare(b.date),
        ),
    [relevantPredictions, kind, deferredQuery],
  );
  const first = new Date((month || today.slice(0, 7)) + '-01');
  const gridStart = new Date(+first - first.getUTCDay() * DAY);
  const days = Array.from({ length: 42 }, (_, i) =>
    iso(new Date(+gridStart + i * DAY)),
  );
  const predictionsByDay = useMemo(
    () => indexPredictionsByDay(filtered.map((p) => ({ ...p, predicted: p.date }))),
    [filtered],
  );
  const dayItems = predictionsByDay.get(selectedDay) || [];
  const monthItems = filtered.filter((p) => p.date.startsWith(month));
  const renderItem = (p: Item) =>
    p.type === 'contest' ? (
      <ContestCardView
        key={p.id}
        card={p.card}
        today={today}
        saved={saved.has(p.card.seriesKey)}
        canSave={!!me?.signedIn}
        onToggleSave={(c) => void toggleSave(c)}
      />
    ) : (
      <ForecastCard
        key={p.id}
        item={p.pred}
        today={today}
        keywords={interestOnly ? interestKeywords : NO_KEYWORDS}
      />
    );
  const reviewQueue = (data?.latest || []).filter(
    (n) => n.kind === '검토 필요' && !n.external,
  );
  const totalRecords = Object.values(data?.bySource || {}).reduce(
    (a, b) => a + b,
    0,
  );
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
        {me && !me.signedIn && (
          <a
            className="help-link signin-link"
            href={'/signin-with-chatgpt?return_to=/%23' + activeSection}
          >
            <span>로그인</span>
          </a>
        )}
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
                ? '전국·교내 공모전과 대회의 접수 시작과 마감을 놓치지 마세요.'
                : activeSection === 'history'
                  ? '지금 접수 중인 공모전과 학교 공지를 확인하세요.'
                  : '공모전 사이트와 학교 게시판의 수집 결과를 확인해요.'}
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
            ? '공모전 사이트와 학교 게시판을 확인하고 있어요. 최대 40초 정도 걸릴 수 있습니다.'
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
              {interestOnly ? '관심 분야 공모전·대회' : '접수 예정·예상 공모전'}
            </span>
            <strong>
              {data
                ? relevantPredictions.filter((p) => kindOf(p) === CONTEST).length
                : '—'}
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
              분석한 공지·공모전
            </span>
            <strong>
              {data ? totalRecords.toLocaleString() : '—'}
              <small>건</small>
            </strong>
            <p>
              학교 공지 {data ? data.collected.toLocaleString() : '—'} · 외부 공모전{' '}
              {data ? data.contestStats.stored.toLocaleString() : '—'}
            </p>
          </div>
          <div className="stat-card">
            <span className="stat-label">
              <span className="stat-icon green">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              지금 접수 중인 공모전
            </span>
            <strong>
              {data ? data.contestStats.open : '—'}
              <small>건</small>
            </strong>
            <p>
              <a
                className="text-link"
                href="#history"
                onClick={(e) => {
                  setHistoryKind(CONTEST);
                  navigate('history', e);
                }}
              >
                접수 중·예정 목록 보기 →
              </a>
            </p>
          </div>
          <a href="#sources" className="stat-link stat-card">
            <span className="stat-label">
              <span className="stat-icon neutral">
                <Link2 size={19} aria-hidden="true" />
              </span>
              연결된 게시판 <ChevronRight size={16} />
            </span>
            <strong>
              {data ? connected + (data.sourceRuns.some((r) => r.ok) ? 1 : 0) : '—'}
              <small>/ {data ? data.sources.length + 1 : '—'}</small>
            </strong>
            <p>학교 게시판과 공모전 사이트 상태</p>
          </a>
        </div>
        <section
          id="forecast"
          className="section view-section"
          hidden={activeSection !== 'forecast'}
          aria-label="예상 일정"
        >
          <AlertSettings
            signedIn={!!me?.signedIn}
            savedCount={saved.size}
          />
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
                  ? '내 관심 분야의 공모전·일정'
                  : '접수 일정과 예상 일정'}
              </h2>
              <p>
                접수 중·접수 예정인 공식 일정이 먼저 나오고, 과거 기록으로 예상한
                일정은 ‘예상’으로 표시해요.
              </p>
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
                          (p) => c === '전체' || kindOf(p) === c,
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
                placeholder="대회명, 주최, 게시판 검색"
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
                  예상은 2개 이상 연도의 기록이 있을 때만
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
                                className={'calendar-event ' + tone(kindOf(p))}
                                key={p.id}
                              >
                                {p.type === 'contest' ? p.card.title : p.pred.title}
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
                      dayItems.map(renderItem)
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
                <div className="forecast-list">{filtered.map(renderItem)}</div>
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
                접수 중·예정인 외부 공모전과 학교 최근 공지 최대 100건을 제목·출처로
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
              {historyCategories.map((category) => (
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
                  <time>{n.external ? '수집 ' : ''}{long(n.date)}</time>
                  <div>
                    <span className={'badge ' + tone(n.kind)}>{n.kind}</span>{' '}
                    {n.applyStatus && (
                      <span
                        className={
                          'badge ' +
                          (n.applyStatus === '접수 중'
                            ? 'green'
                            : n.applyStatus === '접수 예정'
                              ? 'blue'
                              : 'neutral')
                        }
                      >
                        {n.applyStatus}
                      </span>
                    )}{' '}
                    {n.status === '마감' && <span className="badge neutral">마감</span>}{' '}
                    {n.restriction && (
                      <span className="badge restriction">{n.restriction}</span>
                    )}
                    {n.url ? (
                      <External href={n.url}>{n.display || n.title}</External>
                    ) : (
                      <h3>{n.display || n.title}</h3>
                    )}
                    {n.external && (
                      <p className="apply-line">
                        <strong>
                          접수 {n.applyStart ? long(n.applyStart) : '시작일 미확인'} ~{' '}
                          {n.applyEnd ? long(n.applyEnd) : '마감일 미확인'}
                        </strong>
                        {n.applyUrl && (
                          <External className="text-link" href={n.applyUrl}>
                            신청·공식 페이지
                          </External>
                        )}
                      </p>
                    )}
                    <p>
                      {n.organizer ? n.organizer + ' · ' : ''}
                      {n.source}
                      {!n.url && ' · 원문 주소 미확인'}
                      {n.overridden && ' · 관리자 분류'}
                    </p>
                    {me?.admin && !n.external && (
                      <label className="override">
                        <span>분류 수정</span>
                        <select
                          value={n.kind}
                          disabled={overrideBusy === (n.url || n.title)}
                          onChange={(e) => void overrideKind(n, e.target.value)}
                        >
                          {KINDS.map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </label>
                    )}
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
            <h3 className="backtest-title">공모전 접수 일정 역검증</h3>
            <p className="muted">
              3개 연도 이상 기록이 있는 대회에서 앞선 연도만으로 가장 최근 연도를
              예상하고 실제 날짜와 비교했어요.
            </p>
            {data?.backtest.contests.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>날짜 종류</th>
                      <th>검증 건수</th>
                      <th>예상 기간 안</th>
                      <th>오차 중앙값</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.backtest.contests.map((b) => (
                      <tr key={b.field}>
                        <td>{b.field}</td>
                        <td>{b.count}건</td>
                        <td>{b.withinWindow}건</td>
                        <td>{b.medianAbsErrorDays ?? '—'}일</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="panel-placeholder">
                아직 3개 연도 이상 기록이 쌓인 대회가 없어 검증할 수 없어요.
                공모전 기록은 수집할 때마다 저장돼 쌓여요.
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
          {!me?.signedIn ? (
            <div className="empty-state">
              <ShieldCheck size={30} />
              <h3>게시판 관리는 로그인 후 볼 수 있어요</h3>
              <p>예상 일정과 실제 공지는 로그인 없이 볼 수 있어요.</p>
              <a
                className="button primary"
                href="/signin-with-chatgpt?return_to=/%23sources"
              >
                로그인
              </a>
            </div>
          ) : (
          <>
          <div className="section-heading">
            <div>
              <h2>공모전 출처</h2>
              <p>전국 단위 공모전 사이트와 직접 등록한 공식 공고예요.</p>
            </div>
            {me.admin && (
              <button
                className="button"
                onClick={() => {
                  setFormError('');
                  setContestDialog(true);
                }}
              >
                <Plus size={17} />
                공식 공고 등록
              </button>
            )}
          </div>
          {data?.contestsError && (
            <p className="notice warning-notice">{data.contestsError}</p>
          )}
          <div className="source-grid">
            {[
              { source: 'wevity', name: '위비티', url: 'https://www.wevity.com/?c=find&s=1&gub=1' },
              { source: 'manual', name: '관리자 등록 공식 공고', url: '' },
            ].map((x) => {
              const run = data?.sourceRuns.find((r) => r.source === x.source);
              const counts = (data?.externalCounts || []).filter(
                (c) => c.source === x.source,
              );
              const total = counts.reduce((a, c) => a + c.n, 0);
              return (
                <article className="source-card" key={x.source}>
                  <div className="source-top">
                    <Link2 size={18} />
                    <h3>{x.name}</h3>
                    <span
                      className={
                        'connection ' +
                        (x.source === 'manual' || run?.ok ? 'green' : 'coral')
                      }
                    >
                      {x.source === 'manual'
                        ? '직접 등록'
                        : run
                          ? run.ok
                            ? '수집 성공'
                            : '수집 실패'
                          : '수집 전'}
                    </span>
                  </div>
                  <p>
                    저장 {total}건 · 접수 중·예정{' '}
                    {counts.reduce((a, c) => a + (c.open || 0), 0)}건
                  </p>
                  {run && (
                    <p className="small-note">
                      최근 수집{' '}
                      {new Date(run.started_at).toLocaleString('ko-KR', {
                        timeZone: 'Asia/Seoul',
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · 목록 {run.listed}건 · 저장 {run.saved}건 · 상세 {run.details}건
                      {run.error ? ' · ' + run.error : ''}
                    </p>
                  )}
                  {counts.length > 0 && (
                    <p className="small-note">
                      분류: {counts.map((c) => `${c.kind} ${c.n}`).join(' · ')}
                    </p>
                  )}
                  <div className="source-bottom">
                    {x.url ? (
                      <External href={x.url}>사이트 열기</External>
                    ) : (
                      <span>원문 URL·접수 기간을 직접 입력</span>
                    )}
                    <span>기본 연결</span>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="share-panel">
            <h3>출처별 비중 · 분류 결과</h3>
            <ul className="share-list">
              {Object.entries(data?.bySource || {})
                .sort((a, b) => b[1] - a[1])
                .map(([name, n]) => (
                  <li key={name}>
                    <span>{name}</span>
                    <span className="share-bar">
                      <i style={{ width: `${(100 * n) / Math.max(1, totalRecords)}%` }} />
                    </span>
                    <b>
                      {n.toLocaleString()}건 ·{' '}
                      {((100 * n) / Math.max(1, totalRecords)).toFixed(1)}%
                    </b>
                  </li>
                ))}
            </ul>
            <p className="small-note">
              학교 공지 분류:{' '}
              {Object.entries(data?.kindCounts || {})
                .sort((a, b) => b[1] - a[1])
                .map(([k, n]) => `${k} ${n}`)
                .join(' · ') || '—'}
            </p>
          </div>
          {me.admin && reviewQueue.length > 0 && (
            <div className="share-panel">
              <h3>검토 필요 {reviewQueue.length}건</h3>
              <p className="small-note">
                본문이 없거나 대회 성격이 애매한 공지예요. 분류를 고르면 다시
                수집해도 유지돼요.
              </p>
              <ul className="review-list">
                {reviewQueue.map((n) => (
                  <li key={n.url || n.title}>
                    {n.url ? (
                      <External href={n.url}>{n.display || n.title}</External>
                    ) : (
                      <span>{n.display || n.title}</span>
                    )}
                    <select
                      aria-label="분류 선택"
                      value={n.kind}
                      disabled={overrideBusy === (n.url || n.title)}
                      onChange={(e) => void overrideKind(n, e.target.value)}
                    >
                      {KINDS.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!me.admin && (
            <p className="small-note">
              {me.adminConfigured
                ? '관리자만 게시판·공고·분류를 바꿀 수 있어요.'
                : '관리자 계정이 아직 설정되지 않아 읽기 전용이에요. 사이트 설정의 ADMIN_EMAILS에 관리자 이메일을 넣어 주세요.'}
            </p>
          )}
          <div className="section-heading">
            <div>
              <h2>학교 게시판 연결</h2>
              <p>응답 여부와 실제 수집 범위를 구분해서 보여드려요.</p>
            </div>
            {me.admin && (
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
            )}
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
                  {s.custom && me.admin ? (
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
          </>
          )}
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
                <h3>참가 모집만 공모전으로</h3>
                <p>
                  제목과 본문의 참가 신청·접수 정보를 함께 봐요. 교내 선발,
                  학술행사, 연구 참여, 결과·상금 안내는 따로 분류해요.
                </p>
              </article>
              <article>
                <b>02</b>
                <h3>같은 대회를 연도별로 연결</h3>
                <p>
                  주최 기관과 대회명으로 연도별 공고를 잇고, 여러 곳에 올라온
                  같은 공고는 한 카드로 묶어요. 일정이 다르면 주최 기관의 최신
                  공식 공고를 우선해요.
                </p>
              </article>
              <article>
                <b>03</b>
                <h3>근거만큼만 예측</h3>
                <p>
                  기록이 2회뿐이면 ‘과거에는 3월 중순에 접수 시작’처럼 관측된
                  기간만 보여줘요. 3회 이상이면 최근 연도에 무게를 둬 기간을
                  계산하고, 변동이 60일을 넘으면 예측하지 않아요.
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
        open={contestDialog}
        onOpenChange={(open) => {
          if (!saving) setContestDialog(open);
        }}
      >
        <DialogContent className="source-dialog" showCloseButton={false}>
          <div className="dialog-heading">
            <DialogTitle>공식 공고 등록</DialogTitle>
            <DialogClose className="icon-button" disabled={saving} aria-label="닫기">
              <X size={20} />
            </DialogClose>
          </div>
          <DialogDescription>
            자동 수집이 어려운 주최 기관 공고를 원문 주소와 접수 기간으로 등록해요.
            모르는 날짜는 비워 두면 ‘미확인’으로 표시돼요.
          </DialogDescription>
          <form onSubmit={saveContest} className="contest-form">
            {(
              [
                ['title', '대회명', 'text', true, '예: 제13회 산업통상자원부 공공데이터 활용 아이디어 공모전'],
                ['organizer', '주최 기관', 'text', false, '예: 산업통상자원부'],
                ['url', '공고 원문 주소', 'url', true, 'https://...'],
                ['applyUrl', '신청 주소 (따로 있으면)', 'url', false, 'https://...'],
                ['eligibility', '참가 자격', 'text', false, '예: 대학생, 일반인'],
                ['postedAt', '게시일', 'date', false, ''],
                ['applyStart', '접수 시작일', 'date', false, ''],
                ['applyEnd', '접수 마감일', 'date', false, ''],
              ] as const
            ).map(([key, label, type, required, placeholder]) => (
              <label key={key}>
                {label}
                <input
                  type={type}
                  required={required}
                  value={contestForm[key]}
                  placeholder={placeholder}
                  maxLength={type === 'url' ? 1000 : 200}
                  onChange={(e) =>
                    setContestForm((f) => ({ ...f, [key]: e.target.value }))
                  }
                />
              </label>
            ))}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={contestForm.official}
                onChange={(e) =>
                  setContestForm((f) => ({ ...f, official: e.target.checked }))
                }
              />
              주최 기관의 공식 공고예요 (일정이 다르면 이 공고를 우선)
            </label>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <button disabled={saving} className="button primary full-width">
              {saving ? <LoaderCircle size={17} className="spin" /> : <Plus size={17} />}
              {saving ? '저장 중' : '공고 등록'}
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
