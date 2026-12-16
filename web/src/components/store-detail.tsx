import type { Store } from '@/lib/stores';

// 닫기 버튼 모양: 모바일 시트는 X, PC 패널은 "← 목록"
export const CLOSE_STYLE = {
  X: 'x',
  BACK: 'back',
} as const;
export type CloseStyle = (typeof CLOSE_STYLE)[keyof typeof CLOSE_STYLE];

type StoreDetailProps = {
  store: Store;
  titleId: string;
  closeStyle: CloseStyle;
  onClose: () => void;
};

// 매장 상세 내용. PC 왼쪽 패널과 모바일 바텀 시트가 같이 쓴다.
export const StoreDetail = ({
  store,
  titleId,
  closeStyle,
  onClose,
}: StoreDetailProps) => {
  const address = store.addressDetail
    ? `${store.roadAddress}, ${store.addressDetail}`
    : store.roadAddress;

  return (
    <div className="px-5 pt-2 pb-8">
      {closeStyle === CLOSE_STYLE.BACK && (
        <button
          type="button"
          onClick={onClose}
          className="mb-3 -ml-2 flex cursor-pointer items-center gap-1 rounded-full py-1.5 pr-3 pl-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
          목록
        </button>
      )}

      <div className="flex items-start justify-between gap-3">
        <div>
          {/* 카테고리 이름에 이미 가운데 점(카페·디저트)이 있어서, 도보 정보와는 세로선으로 나눈다 */}
          <p className="flex items-center gap-2 text-[13px]">
            <span className="text-accent-700 font-medium">
              {store.category}
            </span>
            <span aria-hidden="true" className="h-3 w-px bg-zinc-300" />
            <span className="text-zinc-600 tabular-nums">
              도보 약 {store.walkMinutes}분 · {store.distance}m
            </span>
          </p>
          <h2
            id={titleId}
            tabIndex={-1}
            className="mt-1 text-xl leading-snug font-bold tracking-tight focus:outline-none"
          >
            {store.name}
          </h2>
          <p className="mt-1 text-sm text-zinc-600">{address}</p>
        </div>

        {closeStyle === CLOSE_STYLE.X && (
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="-mr-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>

      {store.placeUrl && (
        <a
          href={store.placeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="border-accent-200 text-accent-700 hover:border-accent-600 hover:bg-accent-50 mt-4 flex items-center justify-center gap-1 rounded-xl border py-3 text-sm font-semibold transition-colors"
        >
          카카오맵에서 메뉴 보기
          <span className="sr-only"> (새 창)</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}

      <section aria-labelledby={`${titleId}-reviews`} className="mt-8">
        <h3 id={`${titleId}-reviews`} className="text-base font-bold">
          리뷰
        </h3>
        <div className="mt-3 rounded-xl bg-zinc-50 px-4 py-10 text-center">
          <p className="text-sm font-medium text-zinc-700">
            아직 리뷰가 없어요
          </p>
          <p className="mt-1 text-[13px] text-zinc-500">
            곧 메뉴 조합과 사진을 남길 수 있어요.
          </p>
        </div>
      </section>
    </div>
  );
};
