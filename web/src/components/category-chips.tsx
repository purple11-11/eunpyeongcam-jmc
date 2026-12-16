'use client';

import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Category } from '@/lib/stores';

export const ALL = '전체';
export type CategoryFilter = typeof ALL | Category;

type CategoryChipsProps = {
  total: number;
  counts: { category: Category; count: number }[];
  selected: CategoryFilter;
  onChange: (category: CategoryFilter) => void;
};

// 마우스로 이만큼 움직여야 끌기로 본다 (그 전에는 클릭)
const DRAG_THRESHOLD_PX = 6;
// 누른 칩이 줄 가운데로 오도록 가로로만 스크롤한다 (scrollIntoView는 세로 스크롤까지 건드려서 쓰지 않는다)
const centerChip = (row: HTMLElement, chip: HTMLElement) => {
  const left = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  row.scrollTo({ left, behavior: 'smooth' });
};

export const CategoryChips = ({
  total,
  counts,
  selected,
  onChange,
}: CategoryChipsProps) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScroll: number;
    moved: boolean;
  } | null>(null);
  // 끌기가 끝난 직후의 클릭은 칩 선택으로 치지 않는다
  const suppressClickRef = useRef(false);

  const chips: { category: CategoryFilter; count: number }[] = [
    { category: ALL, count: total },
    ...counts,
  ];

  // 마우스로 끌어서 넘기기. 터치는 브라우저 기본 스크롤을 쓴다.
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const row = rowRef.current;
    // 지난번 끌기가 칩 줄 밖에서 끝나 클릭이 안 왔으면 표시가 남아 있으니, 누를 때마다 지운다
    suppressClickRef.current = false;
    if (!row || event.pointerType !== 'mouse' || event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScroll: row.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const row = rowRef.current;
    const drag = dragRef.current;
    if (!row || !drag || drag.pointerId !== event.pointerId) return;
    // 마우스 버튼을 이미 뗐는데 떼는 순간을 놓친 경우(칩 줄 밖에서 뗌 등): 끌기를 끝낸다
    if ((event.buttons & 1) === 0) {
      dragRef.current = null;
      return;
    }
    const dx = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
    if (!drag.moved) {
      drag.moved = true;
      row.setPointerCapture(event.pointerId);
    }
    row.scrollLeft = drag.startScroll - dx;
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) suppressClickRef.current = true;
    dragRef.current = null;
  };

  return (
    <div
      ref={rowRef}
      role="group"
      aria-label="카테고리"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onClickCapture={(event) => {
        if (!suppressClickRef.current) return;
        suppressClickRef.current = false;
        event.stopPropagation();
        event.preventDefault();
      }}
      className="flex scrollbar-none gap-2 overflow-x-auto px-5 py-3 select-none"
    >
      {chips.map(({ category, count }) => {
        const isSelected = category === selected;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={isSelected}
            draggable={false}
            onClick={(event) => {
              if (rowRef.current) {
                centerChip(rowRef.current, event.currentTarget);
              }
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
