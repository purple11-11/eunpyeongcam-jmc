'use client';

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ENDPOINT, api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/format';
import type { RecentReview, RecentReviewsResponse } from '@/lib/reviews';
import type { Store } from '@/lib/stores';

type RecentReviewsProps = {
  stores: Store[];
  // 검색 중이거나 카테고리를 고르면 숨긴다 (불러온 내용은 그대로 둔다)
  hidden: boolean;
  // 값이 바뀌면 다시 불러온다 (이 화면에서 리뷰를 쓰거나 지웠을 때)
  refreshKey: number;
  onSelect: (storeId: string, reviewId: string) => void;
};

// 탭으로 돌아왔을 때 이보다 오래 지났으면 다시 불러온다 (잠깐 다른 탭을 본 정도로는 부르지 않는다)
const STALE_AFTER_MS = 60_000;

// 상세를 닫을 때 포커스를 돌려줄 카드를 찾는 data 속성
export const RECENT_REVIEW_ATTRIBUTE = 'data-recent-review-id';
// 스크롤 위치 계산의 소수점 오차
const EDGE_TOLERANCE_PX = 1;

const SCROLL_DIRECTION = { PREV: -1, NEXT: 1 } as const;
type ScrollDirection = (typeof SCROLL_DIRECTION)[keyof typeof SCROLL_DIRECTION];

export const RecentReviews = memo(function RecentReviews({
  stores,
  hidden,
  refreshKey,
  onSelect,
}: RecentReviewsProps) {
  const headingId = useId();
  const [reviews, setReviews] = useState<RecentReview[]>([]);
  // 마지막으로 불러온 시각과, 탭으로 돌아와서 다시 불러오는 신호
  const loadedAtRef = useRef(0);
  const [returnKey, setReturnKey] = useState(0);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - loadedAtRef.current < STALE_AFTER_MS) return;
      setReturnKey((key) => key + 1);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);
  const rowRef = useRef<HTMLUListElement | null>(null);
  // 좌우 버튼을 누를 수 있는지. 끝에 닿은 쪽 버튼은 끈다
  const [canScroll, setCanScroll] = useState({ prev: false, next: false });

  const updateCanScroll = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const prev = row.scrollLeft > EDGE_TOLERANCE_PX;
    const next =
      row.scrollLeft + row.clientWidth < row.scrollWidth - EDGE_TOLERANCE_PX;
    setCanScroll((current) =>
      current.prev === prev && current.next === next ? current : { prev, next },
    );
  }, []);

  // 줄이 그려질 때, 화면 크기가 바뀌거나 숨김이 풀릴 때, 카드가 늘거나 줄 때 버튼 상태를 다시 잰다
  const setRowRef = useCallback(
    (row: HTMLUListElement | null) => {
      rowRef.current = row;
      if (!row) return;
      const resizeObserver = new ResizeObserver(updateCanScroll);
      resizeObserver.observe(row);
      const mutationObserver = new MutationObserver(updateCanScroll);
      mutationObserver.observe(row, { childList: true });
      return () => {
        resizeObserver.disconnect();
        mutationObserver.disconnect();
      };
    },
    [updateCanScroll],
  );

  // 한 번에 보이는 카드 수만큼 넘긴다 (최소 한 장)
  const scrollByCards = (direction: ScrollDirection) => {
    const row = rowRef.current;
    const card = row?.firstElementChild;
    if (!row || !(card instanceof HTMLElement)) return;
    // 카드 사이 간격은 CSS(gap)에서 읽어서 숫자를 두 군데에 두지 않는다
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const step = card.offsetWidth + gap;
    const cards = Math.max(1, Math.floor(row.clientWidth / step));
    row.scrollBy({ left: direction * cards * step, behavior: 'smooth' });
  };
  const storeById = useMemo(
    () => new Map(stores.map((store) => [store.id, store])),
    [stores],
  );

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<RecentReviewsResponse>(ENDPOINT.RECENT_REVIEWS, {
        signal: controller.signal,
      })
      .then(({ reviews: next }) => {
        loadedAtRef.current = Date.now();
        setReviews(next);
      })
      // 못 불러오면 이 칸만 빼고 목록은 그대로 보여 준다
      .catch(() => {});
    return () => controller.abort();
  }, [refreshKey, returnKey]);

  const items = reviews.flatMap((review) => {
    const store = storeById.get(review.storeId);
    return store ? [{ review, store }] : [];
  });
  if (items.length === 0) return null;

  const now = new Date();

  // 좁은 화면에서도 매장 목록을 많이 가리지 않게 가로로 넘겨 보는 한 줄로 둔다.
  // 스크롤바는 숨기고, 터치는 밀어서, 마우스는 좌우 버튼으로 넘긴다
  return (
    <section
      hidden={hidden}
      aria-labelledby={headingId}
      className="border-b border-zinc-100 bg-amber-50/60 pt-3 pb-4"
    >
      <div className="flex items-center justify-between gap-3 px-5">
        <h2 id={headingId} className="text-sm font-semibold text-zinc-800">
          최근 리뷰
        </h2>
        {(canScroll.prev || canScroll.next) && (
          <div className="flex gap-1">
            <ScrollButton
              label="이전 리뷰"
              disabled={!canScroll.prev}
              onClick={() => scrollByCards(SCROLL_DIRECTION.PREV)}
              path="M15 6l-6 6 6 6"
            />
            <ScrollButton
              label="다음 리뷰"
              disabled={!canScroll.next}
              onClick={() => scrollByCards(SCROLL_DIRECTION.NEXT)}
              path="M9 6l6 6-6 6"
            />
          </div>
        )}
      </div>
      <ul
        ref={setRowRef}
        onScroll={updateCanScroll}
        className="mt-2 flex snap-x scroll-px-5 scrollbar-none gap-2 overflow-x-auto px-5"
      >
        {items.map(({ review, store }) => (
          <li key={review.id} className="w-56 shrink-0 snap-start">
            <button
              type="button"
              {...{ [RECENT_REVIEW_ATTRIBUTE]: review.id }}
              onClick={() => onSelect(store.id, review.id)}
              className="hover:border-accent-500 focus-visible:ring-accent-600 flex h-full w-full cursor-pointer flex-col rounded-xl border border-zinc-200 bg-white p-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <span className="truncate text-[15px] font-semibold">
                {store.name}
              </span>
              {/* 모바일은 지도 아래 공간이 좁아 한 줄, PC는 두 줄까지 보여 준다 */}
              <span className="mt-1 line-clamp-1 text-sm text-zinc-700 lg:line-clamp-2">
                {review.body}
              </span>
              <span className="mt-auto truncate pt-2 text-xs text-zinc-500">
                {review.authorName} ·{' '}
                <time dateTime={review.createdAt}>
                  {formatRelativeTime(review.createdAt, now)}
                </time>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
});

type ScrollButtonProps = {
  label: string;
  disabled: boolean;
  onClick: () => void;
  // 화살표 모양 (24×24 기준 SVG path)
  path: string;
};

const ScrollButton = ({
  label,
  disabled,
  onClick,
  path,
}: ScrollButtonProps) => (
  <button
    type="button"
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="focus-visible:ring-accent-600 flex size-7 cursor-pointer items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-900 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-default disabled:border-zinc-100 disabled:text-zinc-300"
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
      <path d={path} />
    </svg>
  </button>
);
