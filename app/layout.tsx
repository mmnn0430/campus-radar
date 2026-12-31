import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Gothic_A1, Hahmlet } from 'next/font/google';
import { Nav } from './nav.tsx';
import './globals.css';

// Served from this site (no request to Google at page load). Korean glyphs come
// in small unicode-range files, so only the characters on a page are fetched.
const display = Hahmlet({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-display' });
const body = Gothic_A1({ weight: ['400', '500', '700'], subsets: ['latin'], display: 'swap', preload: false, variable: '--font-body' });

export const metadata: Metadata = {
  title: '캠퍼스레이더: 공모전·장학금 예상 일정',
  description: '지난 공고 기록으로 다음 공모전·대외활동·장학금·교환학생 모집 시기를 미리 알려 드려요.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#edf2ef' };

/** A plotting dial: today's bearing in red, the next window in blue. */
function Mark() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden>
      <circle cx="15" cy="15" r="13" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="15" cy="15" r="7.5" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.2" />
      <path d="M15 4.5 A10.5 10.5 0 0 1 25.1 12.2" fill="none" stroke="#2446b8" strokeWidth="3.2" />
      <line x1="15" y1="15" x2="15" y2="1" stroke="#c4301a" strokeWidth="1.8" />
      <circle cx="15" cy="15" r="2" fill="#c4301a" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${display.variable} ${body.variable}`}>
      <body>
        <a className="skip" href="#main">본문으로 건너뛰기</a>
        <header className="top">
          <div className="inner bar">
            <Link href="/" className="mark">
              <Mark /> 캠퍼스레이더
            </Link>
            <Nav />
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <div className="inner">
            <p>예상 일정은 지난 공고가 올라온 날짜로 계산한 참고 정보예요. 신청 전에 꼭 원문 공고를 확인하세요.</p>
            <p>공고의 저작권은 각 학교와 기관에 있어요. 제목과 날짜만 모으고 내용은 원문으로 연결해요.</p>
            <ul>
              <li><Link href="/hidden">숨긴 공고</Link></li>
              <li><Link href="/policy">수집 원칙과 삭제 요청</Link></li>
              <li><Link href="/admin">관리자</Link></li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}
