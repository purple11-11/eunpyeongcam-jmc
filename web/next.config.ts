import type { NextConfig } from 'next';

// 같은 Wi-Fi의 휴대폰에서 개발 서버를 열어 볼 때 쓰는 내 컴퓨터의 내부망 주소 (예: 192.168.0.10)
// .env.local의 DEV_LAN_HOST에 적는다. 개발 서버에서만 쓰이고 배포에는 영향이 없다.
const devLanHost = process.env.DEV_LAN_HOST;

const nextConfig: NextConfig = {
  cacheComponents: true,
  allowedDevOrigins: devLanHost ? [devLanHost] : [],
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
