'use client';

import { memo } from 'react';
import { ArrowUpRight, ChevronRight, Star } from 'lucide-react';
import type { ContestCard } from '@/lib/contest-forecast';
import { DAY } from '@/lib/campus';

const dot = (d: string) => d.slice(5).replace('-', '.');
const full = (d: string) => d.replaceAll('-', '.');
const statusTone: Record<string, string> = {
  '접수 중': 'green',
  '접수 예정': 'blue',
  마감: 'neutral',
  '일정 미확인': 'neutral',
  예상: 'coral',
};

function Ext({ href, children, className = '' }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={15} aria-hidden="true" />
      <span className="sr-only"> (새 탭)</span>
    </a>
  );
}

// The first thing a student needs: when applications open and close.
function Schedule({ card, today }: { card: ContestCard; today: string }) {
  if (card.mode === 'official') {
    const left = card.applyEnd
      ? Math.round((+new Date(card.applyEnd) - +new Date(today)) / DAY)
      : 0;
    return (
      <div className="contest-schedule">
        <div>
          <span>접수 기간</span>
          <strong>
            {card.applyStart ? full(card.applyStart) : '시작일 미확인'} ~{' '}
            {card.applyEnd ? full(card.applyEnd) : '마감일 미확인'}
          </strong>
        </div>
        <div className="deadline">
          <span>마감</span>
          <strong>
            {card.applyEnd
              ? left === 0
                ? '오늘 마감'
                : left > 0
                  ? `D-${left}`
                  : '마감'
              : '미확인'}
          </strong>
        </div>
      </div>
    );
  }
  return (
    <div className="contest-schedule forecast">
      <div>
        <span>예상 접수 시작</span>
        <strong>
          {card.start
            ? card.start.center
              ? `${dot(card.start.from)} ~ ${dot(card.start.to)}`
              : card.start.text.replace(' · 기록 2회', '')
            : card.posted
              ? '시작일 예측 근거 부족'
              : '미확인'}
        </strong>
      </div>
      <div className="deadline">
        <span>예상 마감</span>
        <strong>
          {card.end
            ? card.end.center
              ? `${dot(card.end.from)} ~ ${dot(card.end.to)}`
              : card.end.text.replace(' · 기록 2회', '').replace('과거에는 ', '')
            : card.endNote || '마감일 예측 근거 부족'}
        </strong>
      </div>
    </div>
  );
}

export const ContestCardView = memo(function ContestCardView({
  card,
  today,
  saved,
  canSave,
  onToggleSave,
}: {
  card: ContestCard;
  today: string;
  saved: boolean;
  canSave: boolean;
  onToggleSave: (card: ContestCard) => void;
}) {
  const years = card.evidence.map((e) => e.year);
  const latestEvidence = card.evidence.at(-1);
  return (
    <article className={'contest-card ' + card.mode}>
      <div className="contest-top">
        <span className={'badge ' + statusTone[card.status]}>{card.status}</span>
        <span className={'badge ' + (card.mode === 'official' ? 'green' : 'coral')}>
          {card.mode === 'forecast'
            ? '예상'
            : card.sources.some((s) => s.official)
              ? '공식 확인'
              : '공고 확인'}
        </span>
        {card.restriction && <span className="badge restriction">{card.restriction}</span>}
        <button
          type="button"
          className={'save-button' + (saved ? ' saved' : '')}
          aria-pressed={saved}
          onClick={() => onToggleSave(card)}
          title={canSave ? undefined : '로그인하면 관심 대회를 저장할 수 있어요'}
        >
          <Star size={16} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
          {saved ? '저장됨' : '관심 저장'}
        </button>
      </div>
      <h3>{card.title}</h3>
      <Schedule card={card} today={today} />
      <dl className="contest-meta">
        <div>
          <dt>주최</dt>
          <dd>{card.organizer || '미확인'}</dd>
        </div>
        <div>
          <dt>참가 자격</dt>
          <dd>{card.eligibility || '미확인'}</dd>
        </div>
        {card.mode === 'forecast' && card.posted && (
          <div>
            <dt>공고</dt>
            <dd>{card.posted.text}</dd>
          </div>
        )}
        <div>
          <dt>근거</dt>
          <dd>
            {card.mode === 'official'
              ? card.sources.map((s) => s.name + (s.official ? '(공식)' : '')).join(' · ')
              : `${years.join('·')}년 기록 ${years.length}건${card.variability ? ' · ' + card.variability : ''}`}
          </dd>
        </div>
      </dl>
      {card.notes.map((n) => (
        <p className="small-note warning-text" key={n}>
          {n}
        </p>
      ))}
      {card.mode === 'official' && card.replacedForecast?.start && (
        <p className="small-note">
          예상했던 접수 시작: {card.replacedForecast.start.text}
        </p>
      )}
      <div className="evidence-row">
        {card.mode === 'official' && card.url && (
          <Ext className="text-link original-button" href={card.url}>
            공고 원문
          </Ext>
        )}
        {card.applyUrl && (
          <Ext className="text-link original-button apply" href={card.applyUrl}>
            신청·공식 페이지
          </Ext>
        )}
        {card.mode === 'forecast' && latestEvidence && (
          <Ext className="text-link original-button" href={latestEvidence.url}>
            {latestEvidence.year}년 원문
          </Ext>
        )}
        {card.evidence.length > 0 && (
          <details>
            <summary>
              과거 기록 {card.evidence.length}건
              <ChevronRight size={15} aria-hidden="true" />
            </summary>
            <ul className="evidence-list">
              {card.evidence.map((e) => (
                <li key={e.year + e.url}>
                  <time>{e.year}년</time>
                  <Ext href={e.url}>{e.title}</Ext>
                  <small>
                    {e.applyStart || e.applyEnd
                      ? `접수 ${e.applyStart ? dot(e.applyStart) : '?'} ~ ${e.applyEnd ? dot(e.applyEnd) : '?'}`
                      : e.postedAt
                        ? `게시 ${dot(e.postedAt)}`
                        : '날짜 미확인'}{' '}
                    · {e.source}
                  </small>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </article>
  );
});
