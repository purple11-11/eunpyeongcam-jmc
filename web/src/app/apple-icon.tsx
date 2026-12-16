import { renderSproutIcon } from '@/lib/sprout-icon';

// 아이폰 홈 화면 아이콘. iOS는 투명 배경을 검게 칠해서 옅은 초록 배경을 깐다.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return renderSproutIcon(size.width, '#f0f8f1');
}
