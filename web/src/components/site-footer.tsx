const REPORT_FORM_URL = process.env.NEXT_PUBLIC_REPORT_FORM_URL;
const GITHUB_URL = 'https://github.com/purple11-11/eunpyeongcam-jmc';

export const SiteFooter = () => (
  <footer className="space-y-3 border-t border-zinc-100 px-5 py-8 text-xs leading-relaxed text-zinc-500">
    {REPORT_FORM_URL && (
      <a
        href={REPORT_FORM_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:border-zinc-500"
      >
        빠진 매장 알려 주기
        <span className="sr-only"> (새 창)</span>
      </a>
    )}
    <p>
      SeSAC 은평캠퍼스 교육생이 만든 비공식 프로젝트로, SeSAC·비플페이와 관계가
      없어요.
    </p>
    <p>
      © 2026 은평캠 점메추 ·{' '}
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-zinc-700"
      >
        GitHub
        <span className="sr-only"> (새 창)</span>
      </a>
    </p>
  </footer>
);
