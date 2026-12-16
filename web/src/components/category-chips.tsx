import type { Category } from '@/lib/stores';

export const ALL = '전체';
export type CategoryFilter = typeof ALL | Category;

type CategoryChipsProps = {
  total: number;
  counts: { category: Category; count: number }[];
  selected: CategoryFilter;
  onChange: (category: CategoryFilter) => void;
};

// 누른 칩이 줄 가운데로 오도록 가로로만 스크롤한다 (scrollIntoView는 세로 스크롤까지 건드려서 쓰지 않는다)
const centerChip = (chip: HTMLButtonElement) => {
  const row = chip.parentElement;
  if (!row) return;
  const left = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  row.scrollTo({ left, behavior: 'smooth' });
};

export const CategoryChips = ({
  total,
  counts,
  selected,
  onChange,
}: CategoryChipsProps) => {
  const chips: { category: CategoryFilter; count: number }[] = [
    { category: ALL, count: total },
    ...counts,
  ];

  return (
    <div
      role="group"
      aria-label="카테고리"
      className="relative flex [scrollbar-width:none] gap-2 overflow-x-auto px-5 py-3"
    >
      {chips.map(({ category, count }) => {
        const isSelected = category === selected;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={isSelected}
            onClick={(event) => {
              centerChip(event.currentTarget);
              onChange(category);
            }}
            className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
              isSelected
                ? 'border-accent-700 bg-accent-700 text-white'
                : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
            }`}
          >
            {category}
            <span
              className={`ml-1 tabular-nums ${isSelected ? 'text-accent-100' : 'text-zinc-400'}`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
};
