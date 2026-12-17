'use client';

import { useId, useRef } from 'react';

type StoreSearchProps = {
  value: string;
  onChange: (value: string) => void;
  // 검색 결과 수. 화면 낭독기에 알려 준다 (검색어가 없으면 null)
  resultCount: number | null;
};

export const StoreSearch = ({
  value,
  onChange,
  resultCount,
}: StoreSearchProps) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const clear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  return (
    // 입력할 때마다 바로 거르므로 제출은 키보드만 내린다 (모바일에서 결과를 가리지 않게)
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        inputRef.current?.blur();
      }}
      className="relative px-5 pt-3"
    >
      <label htmlFor={inputId} className="sr-only">
        매장 검색
      </label>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute top-1/2 left-8 mt-1.5 size-4 -translate-y-1/2 text-zinc-400"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      {/* 16px보다 작으면 iOS가 입력할 때 화면을 확대해서 text-base로 둔다 */}
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            onChange('');
          }
        }}
        placeholder="매장 이름으로 찾기 (김밥천국, 뚜레쥬르)"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="focus:border-accent-600 focus:ring-accent-600 h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pr-10 pl-9 text-base placeholder:text-sm placeholder:text-zinc-400 focus:bg-white focus:ring-1 focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <button
          type="button"
          onClick={clear}
          aria-label="검색어 지우기"
          className="absolute top-1/2 right-5 mt-1.5 flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:text-zinc-700"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
      <p aria-live="polite" className="sr-only">
        {resultCount === null ? '' : `${resultCount}곳 찾았어요`}
      </p>
    </form>
  );
};
