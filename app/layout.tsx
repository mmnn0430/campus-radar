import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: '캠퍼스레이더 | 학교 공지 일정 예측',
  description:
    '과거 게시 패턴으로 공모전, 장학금, 교내 프로그램의 다음 공지 시점을 예측합니다.',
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
