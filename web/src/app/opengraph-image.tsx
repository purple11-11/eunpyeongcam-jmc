import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { CAMPUS, CATEGORY, STORES, type Category } from '@/lib/stores';
import { SPROUT_DATA_URL } from '@/lib/sprout-icon';

// 카카오톡 등에 링크를 공유할 때 보이는 미리보기 이미지. 빌드할 때 한 번 만들어진다.
export const alt = '은평캠 점메추: SeSAC 은평캠퍼스 1만 원 식권 사용처 지도';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// 이미지 안 한글을 그리려면 글꼴 파일이 필요하다. Pretendard(OFL 1.1, src/assets/fonts/OFL.txt) 원본을 그대로 쓴다.
const pretendardBold = await readFile(
  join(process.cwd(), 'src/assets/fonts/Pretendard-Bold.otf'),
);

const BG = '#16301e';
const INK = '#ffffff';
const MUTED = 'rgba(255, 255, 255, 0.62)';
const LIME = '#c5e478';

// 지도 영역: 실제 좌표로 매장 점을 찍는다 (카카오 지도 이미지는 쓰지 않는다)
// 학원과 모든 매장이 오른쪽 영역(MAP_AREA) 안에 들어오도록 위치와 배율을 맞춘다.
const MAP_AREA = { left: 660, right: 1140, top: 60, bottom: 570 };
const METERS_PER_DEGREE_LAT = 110_540;
const METERS_PER_DEGREE_LNG = 111_320 * Math.cos((CAMPUS.lat * Math.PI) / 180);

const offsets = STORES.map((store) => ({
  category: store.category,
  dx: (store.lng - CAMPUS.lng) * METERS_PER_DEGREE_LNG,
  dy: (CAMPUS.lat - store.lat) * METERS_PER_DEGREE_LAT,
}));
const xs = [0, ...offsets.map(({ dx }) => dx)];
const ys = [0, ...offsets.map(({ dy }) => dy)];
const PIXELS_PER_METER = Math.min(
  (MAP_AREA.right - MAP_AREA.left) / (Math.max(...xs) - Math.min(...xs)),
  (MAP_AREA.bottom - MAP_AREA.top) / (Math.max(...ys) - Math.min(...ys)),
);
// 학원(기준점)의 화면 위치: 매장 범위가 MAP_AREA 가운데에 오게 한다
const MAP_CENTER = {
  x:
    (MAP_AREA.left + MAP_AREA.right) / 2 -
    ((Math.max(...xs) + Math.min(...xs)) / 2) * PIXELS_PER_METER,
  y:
    (MAP_AREA.top + MAP_AREA.bottom) / 2 -
    ((Math.max(...ys) + Math.min(...ys)) / 2) * PIXELS_PER_METER,
};
const RING_METERS = [250, 500];

const DOT_COLORS: Partial<Record<Category, string>> = {
  [CATEGORY.KOREAN]: '#ff8fab',
  [CATEGORY.CAFE]: '#ffb703',
  [CATEGORY.SNACK]: '#fb8500',
  [CATEGORY.CONVENIENCE]: '#4cc9f0',
  [CATEGORY.GROCERY]: '#90be6d',
};
const DEFAULT_DOT_COLOR = '#b388eb';
const DOT_SIZE = 18;

// 매장이 몰린 곳은 점이 빽빽해 보여서, 이미 남긴 점과 가까운 점은 그리지 않는다.
// 장식용 지도라 모든 매장을 그릴 필요는 없다 (매장 수는 글자로 보여 준다).
const MIN_DOT_GAP = 36;
const dots = offsets
  .map(({ category, dx, dy }) => ({
    category,
    x: MAP_CENTER.x + dx * PIXELS_PER_METER,
    y: MAP_CENTER.y + dy * PIXELS_PER_METER,
  }))
  .reduce<{ category: Category; x: number; y: number }[]>((kept, dot) => {
    const isCrowded = kept.some(
      (other) => Math.hypot(other.x - dot.x, other.y - dot.y) < MIN_DOT_GAP,
    );
    return isCrowded ? kept : [...kept, dot];
  }, []);

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        background: BG,
        fontFamily: 'Pretendard',
        color: INK,
      }}
    >
      {RING_METERS.map((meters) => {
        const radius = meters * PIXELS_PER_METER;
        return (
          <div
            key={meters}
            style={{
              position: 'absolute',
              left: MAP_CENTER.x - radius,
              top: MAP_CENTER.y - radius,
              width: radius * 2,
              height: radius * 2,
              borderRadius: 9999,
              border: '3px dashed rgba(197, 228, 120, 0.28)',
            }}
          />
        );
      })}

      {dots.map(({ category, x, y }, index) => (
        <div
          key={index}
          style={{
            position: 'absolute',
            left: x - DOT_SIZE / 2,
            top: y - DOT_SIZE / 2,
            width: DOT_SIZE,
            height: DOT_SIZE,
            borderRadius: 9999,
            background: DOT_COLORS[category] ?? DEFAULT_DOT_COLOR,
            border: `3px solid ${BG}`,
          }}
        />
      ))}

      {/* 학원 위치 */}
      <div
        style={{
          position: 'absolute',
          left: MAP_CENTER.x - 60,
          top: MAP_CENTER.y - 30,
          width: 120,
          height: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          borderRadius: 9999,
          background: LIME,
          color: BG,
          fontSize: 26,
          boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
        }}
      >
        <img src={SPROUT_DATA_URL} width={30} height={30} alt="" />
        학원
      </div>

      {/* 왼쪽 글자 영역: 지도 점 위로 읽히게 배경색을 옆으로 번지게 깐다 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 620,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '0 0 0 88px',
          background: `linear-gradient(90deg, ${BG} 72%, rgba(22, 48, 30, 0) 100%)`,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: 20,
            letterSpacing: 1.5,
            color: MUTED,
          }}
        >
          SeSAC EunpyeongCam · Lunch Map
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 26,
            fontSize: 84,
            letterSpacing: -3,
          }}
        >
          은평캠 점메추
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: 24,
            fontSize: 30,
            lineHeight: 1.5,
            letterSpacing: -0.5,
            color: MUTED,
          }}
        >
          <div>오늘 점심 어디로 가지?</div>
          <div>{`식권 쓸 수 있는 ${STORES.length}곳, 지도로 한눈에`}</div>
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        {
          name: 'Pretendard',
          data: pretendardBold,
          weight: 700,
          style: 'normal',
        },
      ],
    },
  );
}
