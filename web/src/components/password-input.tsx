'use client';

import { useState, type ComponentProps } from 'react';

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type'> & {
  // 입력 칸과 버튼을 감싸는 틀의 class (flex 안에서 너비를 정할 때)
  wrapperClassName?: string;
};

// 비밀번호 칸. 오른쪽 눈 버튼으로 입력한 글자를 보이거나 숨긴다.
// 비밀번호 관리자와 자동 생성 제안은 끈다 (리뷰마다 직접 정하는 짧은 비밀번호라서).
export const PasswordInput = ({
  wrapperClassName,
  className,
  ...inputProps
}: PasswordInputProps) => {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className={`relative ${wrapperClassName ?? ''}`}>
      <input
        {...inputProps}
        type={isVisible ? 'text' : 'password'}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        className={`${className ?? ''} pr-10`}
      />
      <button
        type="button"
        onClick={() => setIsVisible((visible) => !visible)}
        aria-label={isVisible ? '비밀번호 숨기기' : '비밀번호 보기'}
        aria-controls={inputProps.id}
        className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-lg text-zinc-400 transition-colors hover:text-zinc-600"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-[18px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {isVisible && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </div>
  );
};
