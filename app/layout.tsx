import type { Metadata } from 'next';
import './globals.css';
import './contest.css';
export const metadata: Metadata = {
  title: '캠퍼스레이더 | 공모전·대회 접수 일정',
  description:
    '전국·교내 공모전과 대회의 접수 시작과 마감을 모으고, 과거 기록으로 다음 일정을 예상합니다.',
  openGraph: {
    title: '캠퍼스레이더',
    description: '학교 공지, 놓치기 전에 먼저',
    images: ['/og.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: '캠퍼스레이더',
    description: '공모전 · 장학금 · 교내 프로그램 일정 예측',
    images: ['/og.png'],
  },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
