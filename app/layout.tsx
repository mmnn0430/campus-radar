import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: '캠퍼스레이더 · 공모전·대외활동·장학금 예상 알리미',
  description: '과거 공고를 바탕으로 다음 공모전·장학금·교환학생 모집 시기를 미리 알려 드려요.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#2547d0' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <a className="skip" href="#main">본문으로 건너뛰기</a>
        <header className="top">
          <Link href="/" className="brand">
            <span className="logo" aria-hidden>◎</span> 캠퍼스레이더
          </Link>
          <nav aria-label="주요 메뉴">
            <Link href="/">예상 일정</Link>
            <Link href="/school">우리 학교 연결</Link>
            <Link href="/sources">외부 공고</Link>
            <Link href="/alerts">알림 받기</Link>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          예상 일정은 과거 게시 기록으로 계산한 참고 정보예요. 실제 일정은 반드시 원문 공고에서 확인하세요.
        </footer>
      </body>
    </html>
  );
}
