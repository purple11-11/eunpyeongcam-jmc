import { renderSproutIcon } from '@/lib/sprout-icon';

// 브라우저 탭 아이콘(파비콘)
export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

export default function Icon() {
  return renderSproutIcon(size.width);
}
