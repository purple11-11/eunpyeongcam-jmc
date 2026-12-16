import type { Store } from '@/lib/stores';

type StoreListProps = {
  stores: Store[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export const StoreList = ({ stores, selectedId, onSelect }: StoreListProps) => {
  if (stores.length === 0) {
    return (
      <p className="px-5 py-12 text-center text-sm text-zinc-500">
        이 카테고리에는 아직 매장이 없어요.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-zinc-100">
      {stores.map((store) => (
        <li key={store.id}>
          <StoreCard
            store={store}
            isSelected={store.id === selectedId}
            onSelect={onSelect}
          />
        </li>
      ))}
    </ul>
  );
};

type StoreCardProps = {
  store: Store;
  isSelected: boolean;
  onSelect: (id: string) => void;
};

const StoreCard = ({ store, isSelected, onSelect }: StoreCardProps) => {
  const address = store.addressDetail
    ? `${store.roadAddress}, ${store.addressDetail}`
    : store.roadAddress;

  // 카드 전체를 누르면 선택된다: 이름 버튼의 ::after가 카드를 덮고, 링크는 그 위(z-10)에 둔다
  return (
    <article
      id={`store-${store.id}`}
      className={`relative scroll-my-2 px-5 py-4 transition-colors ${
        isSelected ? 'bg-accent-50' : 'hover:bg-zinc-50'
      }`}
    >
      <p className="flex items-center justify-between gap-3 text-[13px]">
        <span className="text-accent-700 font-medium">{store.category}</span>
        <span className="shrink-0 text-zinc-600 tabular-nums">
          도보 약 {store.walkMinutes}분 · {store.distance}m
        </span>
      </p>

      <div className="mt-1 flex items-start justify-between gap-3">
        <h2 className="text-[17px] leading-snug font-semibold">
          <button
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(store.id)}
            className="focus-visible:after:ring-accent-600 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset"
          >
            {store.name}
          </button>
        </h2>

        {store.placeUrl && (
          <a
            href={store.placeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="border-accent-200 text-accent-700 hover:border-accent-600 hover:bg-accent-50 relative z-10 shrink-0 rounded-full border bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors"
          >
            <span className="sr-only">카카오맵에서 </span>메뉴 보기
            <span className="sr-only"> (새 창)</span>
            <span aria-hidden="true"> ↗</span>
          </a>
        )}
      </div>

      <p className="mt-1 text-sm text-zinc-600">{address}</p>
    </article>
  );
};
