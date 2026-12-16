const numberFormat = new Intl.NumberFormat('ko-KR');

// 금액 등 화면 숫자는 천 단위 쉼표를 넣는다 (9990 → 9,990)
export const formatNumber = (value: number) => numberFormat.format(value);

// 서버 시각(UTC)을 한국 날짜로 보여 준다 (예: 12월 16일)
const reviewDateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
});

export const formatReviewDate = (isoString: string) =>
  reviewDateFormat.format(new Date(isoString));
