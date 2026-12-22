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

// 최근 리뷰처럼 "얼마 전"이 중요한 곳에 쓴다. 일주일이 넘으면 날짜로 보여 준다
const MINUTE_MS = 60_000;
export const formatRelativeTime = (isoString: string, now = new Date()) => {
  const minutes = Math.floor(
    (now.getTime() - new Date(isoString).getTime()) / MINUTE_MS,
  );
  // 기기 시계가 서버보다 느리면 음수가 나와서 같이 "방금"으로 본다
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return formatReviewDate(isoString, now);
};
