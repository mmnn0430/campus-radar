'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  ['/', '예상 일정'],
  ['/majors', '기관·협회 대회'],
  ['/saved', '관심 공고'],
  ['/school', '우리 학교'],
  ['/sources', '외부 공고'],
  ['/alerts', '알림 받기'],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="주요 메뉴">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
