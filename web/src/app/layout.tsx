import type { Metadata, Viewport } from 'next';
import './globals.css';

const TITLE = '은평캠 점메추';
const DESCRIPTION =
  'SeSAC 은평캠퍼스 1만 원 식권(비플페이) 사용처를 카테고리와 지도로 모아 봤어요.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: 'website',
    locale: 'ko_KR',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
