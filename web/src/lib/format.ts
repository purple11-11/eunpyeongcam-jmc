const numberFormat = new Intl.NumberFormat('ko-KR');

// 금액 등 화면 숫자는 천 단위 쉼표를 넣는다 (9990 → 9,990)
export const formatNumber = (value: number) => numberFormat.format(value);

// 서버 시각(UTC)을 한국 날짜로 보여 준다. 올해면 "12월 16일", 다른 해면 "2026년 12월 16일"
const TIME_ZONE = 'Asia/Seoul';
const yearFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  year: 'numeric',
});
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  month: 'long',
  day: 'numeric',
});
const dateWithYearFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

export const formatReviewDate = (isoString: string, now = new Date()) => {
  const date = new Date(isoString);
  return yearFormat.format(date) === yearFormat.format(now)
    ? dateFormat.format(date)
    : dateWithYearFormat.format(date);
};
