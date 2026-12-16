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

  // 카드 전체를 누르면 상세가 열린다: 이름 버튼의 ::after가 카드 전체를 덮는다. 카카오맵 링크는 상세에만 둔다
  return (
    <article
      id={`store-${store.id}`}
      className={`relative px-5 py-4 transition-colors ${
        isSelected ? 'bg-accent-50' : 'hover:bg-zinc-50'
      }`}
    >
      <p className="flex items-center justify-between gap-3 text-[13px]">
        <span className="text-accent-700 font-medium">{store.category}</span>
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
