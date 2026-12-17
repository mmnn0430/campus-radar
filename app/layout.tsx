import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Black_Han_Sans, IBM_Plex_Sans_KR } from 'next/font/google';
import { Nav } from './nav.tsx';
import './globals.css';

// Served from this site (no request to Google at page load). Korean glyphs come
// in small unicode-range files, so only the characters on a page are fetched.
const display = Black_Han_Sans({ weight: '400', subsets: ['latin'], display: 'swap', preload: false, variable: '--font-display' });
const body = IBM_Plex_Sans_KR({ weight: ['400', '600', '700'], subsets: ['latin'], display: 'swap', preload: false, variable: '--font-body' });

export const metadata: Metadata = {
  title: '캠퍼스레이더 · 공모전·장학금 예상 일정',
  description: '지난 공고 기록으로 다음 공모전·대외활동·장학금·교환학생 모집 시기를 미리 알려 드려요.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#2a3cf5' };

/** Radar sweep drawn as a planner ring: the app's mark. */
function Mark() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden>
      <circle cx="15" cy="15" r="13" fill="none" stroke="#fff" strokeWidth="2.5" />
      <circle cx="15" cy="15" r="7" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" />
      <path d="M15 15 L15 2 A13 13 0 0 1 27.4 11 Z" fill="#fff04a" />
      <circle cx="15" cy="15" r="2.4" fill="#fff" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${display.variable} ${body.variable}`}>
      <body>
        <a className="skip" href="#main">본문으로 건너뛰기</a>
        <div className="cover">
          <header className="inner bar">
            <Link href="/" className="mark">
              <Mark /> 캠퍼스레이더
            </Link>
            <Nav />
          </header>
        </div>
        <main id="main">{children}</main>
        <footer className="foot">
          <div className="inner">
            예상 일정은 지난 공고가 올라온 날짜로 계산한 참고 정보예요. 신청 전에 꼭 원문 공고를 확인하세요.{' '}
            공고의 저작권은 각 학교와 기관에 있어요. 제목과 날짜만 모으고 내용은 원문으로 연결해요.{' '}
            <Link href="/hidden">숨긴 공고</Link> · <Link href="/policy">수집 원칙과 삭제 요청</Link> · <Link href="/admin">관리자</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
