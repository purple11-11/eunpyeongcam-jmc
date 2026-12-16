import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

const TITLE = '은평캠 점메추';
const DESCRIPTION =
  'SeSAC 은평캠퍼스 1만 원 식권(비플페이) 사용처를 카테고리와 지도로 모아 봤어요.';

// 공유 미리보기 이미지처럼 절대 주소가 필요한 메타데이터의 기준 주소
const SITE_URL = 'https://eunpyeongcam-jmc.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: 'website',
    locale: 'ko_KR',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
