import { memo, type ReactNode } from 'react';
import { formatNumber } from '@/lib/format';
import type { Store } from '@/lib/stores';

type StoreListProps = {
  stores: Store[];
  // 매장 id → 리뷰 수. 아직 못 불러왔거나 리뷰가 없는 매장은 빠져 있다
  reviewCounts: Record<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  // 보여 줄 매장이 없을 때 대신 보여 줄 내용 (검색 결과 없음 등)
  emptyState: ReactNode;
};

// 검색어를 칠 때마다 다시 그리지 않도록 memo한다 (받는 값이 그대로면 건너뜀)
export const StoreList = memo(function StoreList({
  stores,
  reviewCounts,
  emptyState,
  selectedId,
  onSelect,
}: StoreListProps) {
  if (stores.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-5 py-12 text-center text-sm text-zinc-500">
        {emptyState}
      </div>
    );
  }

  return (
    <ul className="divide-y divide-zinc-100">
      {stores.map((store) => (
        <li key={store.id}>
          <StoreCard
            store={store}
            reviewCount={reviewCounts[store.id] ?? 0}
            isSelected={store.id === selectedId}
            onSelect={onSelect}
          />
        </li>
      ))}
    </ul>
  );
});

type StoreCardProps = {
  store: Store;
  reviewCount: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
};

const StoreCard = ({
  store,
  reviewCount,
  isSelected,
  onSelect,
}: StoreCardProps) => {
  const address = store.addressDetail
    ? `${store.roadAddress}, ${store.addressDetail}`
    : store.roadAddress;

  // 카드 전체를 누르면 상세가 열린다: 이름 버튼의 ::after가 카드 전체를 덮는다. 카카오맵 링크는 상세에만 둔다
  return (
    <article
      id={`store-${store.id}`}
      className={`relative px-5 py-4 transition-colors ${
        isSelected ? 'bg-accent-50' : 'hover:bg-zinc-50'
      }`}
    >
      <p className="flex items-center justify-between gap-3 text-[13px]">
        {/* 카테고리 이름에 이미 가운데 점(카페·디저트)이 있어서, 리뷰 수와는 상세처럼 세로선으로 나눈다.
            리뷰가 없는 매장은 0을 보여 주지 않는다 (목록이 0으로 도배되지 않게) */}
        <span className="flex items-center gap-2">
          <span className="text-accent-700 font-medium">{store.category}</span>
          {reviewCount > 0 && (
            <>
              <span aria-hidden="true" className="h-3 w-px bg-zinc-300" />
              <span className="text-zinc-600 tabular-nums">
                리뷰 {formatNumber(reviewCount)}
              </span>
            </>
          )}
        </span>
        <span className="shrink-0 text-zinc-600 tabular-nums">
          도보 약 {store.walkMinutes}분 · {store.distance}m
        </span>
      </p>

      <h2 className="mt-1 text-[17px] leading-snug font-semibold">
        <button
          type="button"
          onClick={() => onSelect(store.id)}
          className="focus-visible:after:ring-accent-600 cursor-pointer text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset"
        >
          {store.name}
        </button>
      </h2>

      <p className="mt-1 text-sm text-zinc-600">{address}</p>
    </article>
  );
};
