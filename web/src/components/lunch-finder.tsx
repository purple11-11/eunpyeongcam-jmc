'use client';

import Image from 'next/image';
import { useRef, useState, useSyncExternalStore } from 'react';
import { CATEGORY_ORDER, type Category, type Store } from '@/lib/stores';
import { CategoryChips, ALL, type CategoryFilter } from './category-chips';
import { StoreList } from './store-list';
import { StoreMap } from './store-map';
import { SiteFooter } from './site-footer';
import { ReportLink } from './report-link';

type LunchFinderProps = {
  stores: Store[];
};

// Tailwind의 lg 기준(64rem)과 같아야 한다
const DESKTOP_QUERY = '(min-width: 64rem)';

const subscribeDesktop = (onChange: () => void) => {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

// 지도는 한 개만 만든다. 숨긴 지도(display: none)는 크기가 0이라 카카오 지도가 깨지기 때문이다.
const useIsDesktop = () =>
  useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );

const countByCategory = (stores: Store[]) => {
  const counts = new Map<Category, number>();
  for (const store of stores) {
    counts.set(store.category, (counts.get(store.category) ?? 0) + 1);
  }
  return CATEGORY_ORDER.filter((category) => counts.has(category)).map(
    (category) => ({ category, count: counts.get(category) ?? 0 }),
  );
};

export const LunchFinder = ({ stores }: LunchFinderProps) => {
  const [category, setCategory] = useState<CategoryFilter>(ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const isDesktop = useIsDesktop();
  const listScrollRef = useRef<HTMLDivElement>(null);

  const visibleStores =
    category === ALL
      ? stores
      : stores.filter((store) => store.category === category);
  const selectedStore =
    visibleStores.find((store) => store.id === selectedId) ?? null;

  // 카테고리를 바꾸면 새 목록을 처음부터 보여 준다
  const handleCategoryChange = (next: CategoryFilter) => {
    setCategory(next);
    setSelectedId(null);
    listScrollRef.current?.scrollTo({ top: 0 });
  };

  // 지도에서 마커를 누르면 목록의 해당 매장이 목록 맨 위에 오도록 스크롤한다.
  // scrollIntoView는 바깥 화면까지 같이 스크롤할 수 있어서 목록 영역만 직접 스크롤한다.
  const handleSelectFromMap = (id: string) => {
    setSelectedId(id);
    const list = listScrollRef.current;
    const card = document.getElementById(`store-${id}`);
    if (!list || !card) return;
    const top =
      list.scrollTop +
      card.getBoundingClientRect().top -
      list.getBoundingClientRect().top;
    list.scrollTo({ top, behavior: 'smooth' });
  };

  const map = (
    <StoreMap
      stores={visibleStores}
      selectedStore={selectedStore}
      onSelect={handleSelectFromMap}
    />
  );

  // 화면 전체는 스크롤하지 않고, 목록 영역만 스크롤한다 (앱처럼 지도와 필터가 늘 보이게)
  return (
    <div className="h-svh lg:grid lg:grid-cols-[420px_1fr]">
      <div className="flex h-full min-h-0 flex-col lg:border-r lg:border-zinc-100">
        <header className="shrink-0 px-5 pt-5 pb-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
              {/* 파비콘과 같은 🌱 이미지(src/app/icon.svg). 텍스트 이모지는 OS마다 모양이 달라 이미지로 쓴다 */}
              <Image
                src="/icon.svg"
                alt=""
                width={26}
                height={26}
                unoptimized
              />
              은평캠 점메추
            </h1>
            <ReportLink />
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            1만 원 식권 사용처 {stores.length}곳 · 학원에서 가까운 순
          </p>
        </header>

        {!isDesktop && <div className="h-[32svh] shrink-0">{map}</div>}

        <div className="shrink-0 border-b border-zinc-100">
          <CategoryChips
            total={stores.length}
            counts={countByCategory(stores)}
            selected={category}
            onChange={handleCategoryChange}
          />
        </div>

        <div
          ref={listScrollRef}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <StoreList
            stores={visibleStores}
            selectedId={selectedStore?.id ?? null}
            onSelect={setSelectedId}
          />
          <SiteFooter />
        </div>
      </div>

      {isDesktop && <div className="h-svh">{map}</div>}
    </div>
  );
};
