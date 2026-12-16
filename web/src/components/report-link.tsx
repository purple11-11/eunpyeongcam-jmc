const REPORT_FORM_URL = process.env.NEXT_PUBLIC_REPORT_FORM_URL;

// 새 매장·정보 수정·폐업을 받는 구글 폼 링크. 폼 주소가 없으면 보이지 않는다.
export const ReportLink = () => {
  // if (!REPORT_FORM_URL) return null;
  return (
    <a
      href={REPORT_FORM_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="hover:border-accent-500 hover:text-accent-700 shrink-0 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors"
    >
      매장 제보하기
      <span className="sr-only"> (새 창)</span>
    </a>
  );
};
