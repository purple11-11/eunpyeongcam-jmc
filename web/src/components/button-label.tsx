import type { ReactNode } from 'react';

type ButtonLabelProps = {
  loading: boolean;
  children: ReactNode;
};

// 버튼 글자. 처리 중이면 글자 자리에 스피너를 보여 준다.
// 글자는 투명하게 남겨서 버튼 너비가 바뀌지 않게 하고, 화면 낭독기에는 "처리 중"이라고 읽어 준다.
// 버튼에 relative를 줘야 스피너가 가운데에 온다.
export const ButtonLabel = ({ loading, children }: ButtonLabelProps) => (
  <>
    <span className={loading ? 'invisible' : undefined}>{children}</span>
    {loading && (
      <span className="absolute inset-0 flex items-center justify-center">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-4 animate-spin motion-reduce:animate-none"
          fill="none"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke="currentColor"
            strokeOpacity="0.3"
            strokeWidth="3"
          />
          <path
            d="M21 12a9 9 0 0 0-9-9"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
        <span className="sr-only">처리 중</span>
      </span>
    )}
  </>
);
