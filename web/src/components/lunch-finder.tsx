'use client';

import Image from 'next/image';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ENDPOINT, api } from '@/lib/api';
import type { ReviewCountsResponse } from '@/lib/reviews';
import { CATEGORY_ORDER, type Category, type Store } from '@/lib/stores';
import { CategoryChips, ALL, type CategoryFilter } from './category-chips';
import { StoreList } from './store-list';
import { StoreMap } from './store-map';
import { SiteFooter } from './site-footer';
import { ReportLink } from './report-link';
import { CLOSE_STYLE, StoreDetail, type CloseStyle } from './store-detail';
import { StorePanel } from './store-panel';
import { StoreSheet } from './store-sheet';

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
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const listScrollRef = useRef<HTMLDivElement>(null);
  const mobileMapRef = useRef<HTMLDivElement>(null);
  const detailTitleId = useId();
  // 매장 id → 리뷰 수 (목록 카드에 표시). 못 불러오면 숫자 없이 목록만 보여 준다
  const [reviewCounts, setReviewCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<ReviewCountsResponse>(ENDPOINT.REVIEW_COUNTS, {
        signal: controller.signal,
      })
      // 그 사이 상세에서 받은 숫자가 더 최신이라 덮어쓰지 않는다
      .then(({ counts }) =>
        setReviewCounts((current) => ({ ...counts, ...current })),
      )
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // 상세에서 리뷰를 불러오거나 쓰고 지우면 카드 숫자도 맞춘다
  const handleReviewTotalChange = useCallback(
    (storeId: string, total: number) =>
      setReviewCounts((current) =>
        current[storeId] === total ? current : { ...current, [storeId]: total },
      ),
    [],
  );

  const visibleStores =
    category === ALL
      ? stores
      : stores.filter((store) => store.category === category);
  const selectedStore =
    visibleStores.find((store) => store.id === selectedId) ?? null;

  // 매장을 고르면 지도 이동과 함께 상세(PC 왼쪽 패널, 모바일 바텀 시트)를 연다.
  // 모바일에서 뒤로 가기를 누르면 사이트를 벗어나지 않고 상세만 닫히도록 기록을 하나 쌓는다.
  const openDetail = (id: string) => {
    setSelectedId(id);
    if (isDetailOpen) return;
    window.history.pushState({ storeDetail: true }, '');
    setIsDetailOpen(true);
  };

  const closeDetail = useCallback(() => {
    if (!isDetailOpen) return;
    setIsDetailOpen(false);
    if (window.history.state?.storeDetail) window.history.back();
    // 닫으면 그 매장 카드로 포커스를 돌려준다
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(`#store-${selectedId} button`)
        ?.focus({ preventScroll: true });
    });
  }, [isDetailOpen, selectedId]);

  useEffect(() => {
    const handlePopState = () => setIsDetailOpen(false);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // 열리면 매장 이름으로 포커스를 옮겨 화면 낭독기가 바로 읽게 한다
  useEffect(() => {
    if (!isDetailOpen) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById(detailTitleId)?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [isDetailOpen, detailTitleId]);

  // 카테고리를 바꾸면 새 목록을 처음부터 보여 준다
  const handleCategoryChange = (next: CategoryFilter) => {
    setCategory(next);
    setSelectedId(null);
    listScrollRef.current?.scrollTo({ top: 0 });
  };

  // 지도에서 마커를 누르면 목록의 해당 매장이 목록 맨 위에 오도록 스크롤한다.
  // scrollIntoView는 바깥 화면까지 같이 스크롤할 수 있어서 목록 영역만 직접 스크롤한다.
  const handleSelectFromMap = (id: string) => {
    openDetail(id);
    const list = listScrollRef.current;
    const card = document.getElementById(`store-${id}`);
    if (!list || !card) return;
    const top =
      list.scrollTop +
      card.getBoundingClientRect().top -
      list.getBoundingClientRect().top;
    list.scrollTo({ top, behavior: 'smooth' });
  };

  const detail = (store: Store, closeStyle: CloseStyle) => (
    <StoreDetail
      store={store}
      titleId={detailTitleId}
      closeStyle={closeStyle}
      onClose={closeDetail}
      onReviewTotalChange={handleReviewTotalChange}
    />
  );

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

        {!isDesktop && (
          <div ref={mobileMapRef} className="h-[32svh] shrink-0">
            {map}
          </div>
        )}

        {/* 본문(main): 카테고리와 매장 목록. PC에서는 상세 패널이 이 영역을 덮는다 */}
        <main className="relative flex min-h-0 flex-1 flex-col">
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
              reviewCounts={reviewCounts}
              selectedId={selectedStore?.id ?? null}
              onSelect={openDetail}
            />
            <SiteFooter />
          </div>

          {isDesktop && isDetailOpen && selectedStore && (
            <StorePanel onClose={closeDetail} labelledBy={detailTitleId}>
              {detail(selectedStore, CLOSE_STYLE.BACK)}
            </StorePanel>
          )}
        </main>
      </div>

      {isDesktop && <div className="h-svh">{map}</div>}

      {!isDesktop && (
        <StoreSheet
          open={isDetailOpen && selectedStore !== null}
          onClose={closeDetail}
          labelledBy={detailTitleId}
          anchorRef={mobileMapRef}
        >
          {selectedStore && detail(selectedStore, CLOSE_STYLE.X)}
        </StoreSheet>
      )}
    </div>
  );
};
