import { ImageResponse } from 'next/og';

// 파비콘·홈 화면 아이콘에 쓰는 🌱 이모지 이미지.
// 기기마다 이모지 모양이 달라지지 않게 Noto 이모지(Apache 2.0)로 PNG를 만든다. 이모지 그림은 빌드할 때 받아 온다.
export const renderSproutIcon = (pixels: number, background?: string) =>
  new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background,
        fontSize: background ? pixels * 0.68 : pixels * 0.9,
      }}
    >
      🌱
    </div>,
    { width: pixels, height: pixels, emoji: 'noto' },
  );
