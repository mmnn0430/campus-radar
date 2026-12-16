'use client';

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import { Check, LoaderCircle, Plus, Target, X } from 'lucide-react';
import { MAX_KEYWORDS, validateKeywords } from '@/lib/interests';
import type { School } from '@/lib/schools';

export function InterestSettings({
  school,
  ready,
  keywords,
  enabled,
  onKeywordsChange,
  onEnabledChange,
}: {
  school: School;
  ready: boolean;
  keywords: string[];
  enabled: boolean;
  onKeywordsChange: Dispatch<SetStateAction<string[]>>;
  onEnabledChange: Dispatch<SetStateAction<boolean>>;
}) {
  const [draft, setDraft] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [signInRequired, setSignInRequired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const dirty =
    !!input.trim() || JSON.stringify(draft) !== JSON.stringify(keywords);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setError('');
    setSignInRequired(false);
    const timeout = setTimeout(() => controller.abort(), 12000);
    void (async () => {
      try {
        const response = await fetch('/api/interests?school=' + school.id, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const result = (await response.json()) as {
          schoolId?: string;
          keywords?: unknown;
          error?: string;
        };
        if (response.status === 401 && requestRef.current === controller)
          setSignInRequired(true);
        if (!response.ok || result.schoolId !== school.id)
          throw new Error(result.error || '설정을 불러오지 못했어요.');
        const values = validateKeywords(result.keywords);
        if (requestRef.current !== controller) return;
        setDraft(values);
        onKeywordsChange(values);
        onEnabledChange(values.length > 0);
        setLoaded(true);
      } catch (err) {
        if (requestRef.current === controller)
          setError(
            err instanceof Error && err.name !== 'AbortError'
              ? err.message
              : '설정 연결 시간이 초과됐어요. 다시 시도해 주세요.',
          );
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
      controller.abort();
    };
  }, [ready, school.id, retry, onKeywordsChange, onEnabledChange]);

  function add(value = input) {
    try {
      setDraft(validateKeywords([...draft, value]));
      setInput('');
      setError('');
      setMessage('');
      inputRef.current?.focus();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    let values: string[];
    try {
      values = validateKeywords(input.trim() ? [...draft, input] : draft);
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setSaving(true);
    setError('');
    setMessage('');
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/api/interests?school=' + school.id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: values }),
        signal: controller.signal,
      });
      const result = (await response.json()) as {
        schoolId?: string;
        keywords?: unknown;
        error?: string;
      };
      if (response.status === 401 && requestRef.current === controller) {
        setSignInRequired(true);
        setLoaded(false);
      }
      if (!response.ok || result.schoolId !== school.id)
        throw new Error(result.error || '저장하지 못했어요.');
      const saved = validateKeywords(result.keywords);
      if (requestRef.current !== controller) return;
      onKeywordsChange(saved);
      onEnabledChange(saved.length > 0);
      setDraft(saved);
      setInput('');
      setMessage(
        saved.length
          ? '저장했어요. 관련 예상 일정을 목록과 달력에 적용했어요.'
          : '관심 키워드를 지웠어요. 전체 예상 일정을 보여드려요.',
      );
    } catch (err) {
      if (requestRef.current === controller)
        setError(
          err instanceof Error && err.name !== 'AbortError'
            ? err.message
            : '저장 응답을 확인하지 못했어요. 다시 시도해 주세요.',
        );
    } finally {
      clearTimeout(timeout);
      if (requestRef.current === controller) setSaving(false);
    }
  }

  return (
    <div className="interest-panel" aria-labelledby="interest-title">
      <div className="interest-heading">
        <div>
          <h3 id="interest-title">
            <Target size={21} aria-hidden="true" /> 나의 관심 분야
          </h3>
          <p>관심 있는 대회·활동을 미리 준비해 보세요.</p>
        </div>
        <div
          className="segmented interest-mode"
          role="group"
          aria-label="관심 분야 보기"
        >
          <button
            type="button"
            aria-pressed={!enabled}
            onClick={() => onEnabledChange(false)}
          >
            전체 예상
          </button>
          <button
            type="button"
            aria-pressed={enabled}
            disabled={!keywords.length}
            onClick={() => onEnabledChange(true)}
          >
            관심 분야만
          </button>
        </div>
      </div>
      <form onSubmit={save}>
        <label htmlFor="interest-keyword" className="interest-label">
          관심 키워드 <span>최대 {MAX_KEYWORDS}개 · 하나라도 맞으면 표시</span>
        </label>
        <div className="interest-input-row">
          <input
            ref={inputRef}
            id="interest-keyword"
            value={input}
            maxLength={30}
            autoComplete="off"
            placeholder="예: 반도체, 반도체 설계 (하나씩 추가)"
            aria-describedby="interest-scope"
            disabled={!loaded || saving || draft.length >= MAX_KEYWORDS}
            onChange={(event) => {
              setInput(event.target.value);
              setError('');
            }}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.nativeEvent.isComposing &&
                input.trim()
              ) {
                event.preventDefault();
                add();
              }
            }}
          />
          <button
            className="button"
            type="button"
            disabled={
              !loaded || saving || !input.trim() || draft.length >= MAX_KEYWORDS
            }
            onClick={() => add()}
          >
            <Plus size={17} aria-hidden="true" /> 추가
          </button>
        </div>
        <div className="interest-chips" aria-label="설정할 관심 키워드">
          {draft.map((keyword) => (
            <span key={keyword}>
              {keyword}
              <button
                type="button"
                disabled={saving || !loaded}
                aria-label={keyword + ' 키워드 삭제'}
                onClick={() => {
                  setDraft(draft.filter((k) => k !== keyword));
                  setMessage('');
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </span>
          ))}
          {loaded && !draft.length && (
            <button
              className="interest-example"
              type="button"
              onClick={() => add('반도체')}
              disabled={saving}
            >
              <Plus size={15} aria-hidden="true" /> 반도체로 시작하기
            </button>
          )}
        </div>
        <div className="interest-save-row">
          <p>
            {!loaded
              ? error
                ? '기존 설정을 확인한 뒤 수정할 수 있어요.'
                : '관심 키워드를 불러오는 중이에요…'
              : dirty
                ? '변경한 키워드는 저장 후 적용돼요.'
                : `${school.name} · 내 계정에 저장되는 설정이에요.`}
          </p>
          <button
            type="submit"
            className="button primary"
            disabled={!loaded || saving || !dirty}
          >
            {saving ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Check size={17} />
            )}{' '}
            {saving ? '저장 중' : '저장하고 적용'}
          </button>
        </div>
      </form>
      {error && (
        <div className="interest-error" role="alert">
          {error}
          {signInRequired ? (
            <a
              className="text-link"
              target="_top"
              href={
                '/signin-with-chatgpt?return_to=' +
                encodeURIComponent('/?school=' + school.id + '#forecast')
              }
            >
              로그인하고 설정하기
            </a>
          ) : (
            !loaded && (
              <button
                type="button"
                className="text-link"
                onClick={() => setRetry(retry + 1)}
              >
                다시 불러오기
              </button>
            )
          )}
        </div>
      )}
      {message && (
        <p className="interest-message" role="status">
          {message}
        </p>
      )}
      <p id="interest-scope" className="interest-scope">
        연결된 학교·학과 게시판의 최근 3개년 공지 제목과 확인된 본문에서 찾아요.
        기록이 충분한 활동만 3개월 앞까지 예상하며, 예상일은 행사일이 아닌 공지
        게시일이에요.
      </p>
    </div>
  );
}
