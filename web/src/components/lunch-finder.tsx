'use client';

import Image from 'next/image';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ENDPOINT, api } from '@/lib/api';
import type { ReviewCountsResponse } from '@/lib/reviews';
import { buildSearchIndex, hasSearchKeyword, searchStores } from '@/lib/search';
import { CATEGORY_ORDER, type Category, type Store } from '@/lib/stores';
import { CategoryChips, ALL, type CategoryFilter } from './category-chips';
import { RECENT_REVIEW_ATTRIBUTE, RecentReviews } from './recent-reviews';
import { StoreList } from './store-list';
import { StoreMap } from './store-map';
import { SiteFooter } from './site-footer';
import { ReportLink } from './report-link';
import { CLOSE_STYLE, StoreDetail, type CloseStyle } from './store-detail';
import { StorePanel } from './store-panel';
import { StoreSheet } from './store-sheet';
import type { ReviewFocusRequest } from './store-reviews';
import { StoreSearch } from './store-search';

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

// 칩 숫자는 검색 결과 기준으로 센다. 0곳인 칩은 숨기되, 지금 고른 칩은 남겨 둔다 (고른 걸 잃지 않게)
const countByCategory = (stores: Store[], selected: CategoryFilter) => {
  const counts = new Map<Category, number>();
  for (const store of stores) {
    counts.set(store.category, (counts.get(store.category) ?? 0) + 1);
  }
  return CATEGORY_ORDER.filter(
    (category) => counts.has(category) || category === selected,
  ).map((category) => ({ category, count: counts.get(category) ?? 0 }));
};

export const LunchFinder = ({ stores }: LunchFinderProps) => {
  const [category, setCategory] = useState<CategoryFilter>(ALL);
  const [query, setQuery] = useState('');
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

  // 최근 리뷰를 다시 불러오는 신호. 상세에서 리뷰를 쓰거나 지우면 1 늘린다
  const [recentRefreshKey, setRecentRefreshKey] = useState(0);
  // 상세에서 마지막으로 본 매장별 리뷰 수. 상세를 처음 열 때 불러온 수와, 쓰고 지워서 바뀐 수를 가르는 데 쓴다
  const shownTotalsRef = useRef<Record<string, number>>({});

  // 상세에서 리뷰를 불러오거나 쓰고 지우면 카드 숫자도 맞춘다
  const handleReviewTotalChange = useCallback(
    (storeId: string, total: number) => {
      const previous = shownTotalsRef.current[storeId];
      shownTotalsRef.current[storeId] = total;

      if (previous !== undefined && previous !== total) {
        setRecentRefreshKey((key) => key + 1);
      }
      setReviewCounts((current) =>
        current[storeId] === total ? current : { ...current, [storeId]: total },
      );
    },
    [],
  );

  // 검색창은 입력 즉시 바뀌고, 목록·지도는 늦춘 검색어로 그린다.
  // 지도 점(68개)을 다시 그리는 게 무거워서, 빠르게 치는 동안엔 React가 중간 글자의 그리기를 건너뛰고 마지막 글자로만 그린다.
  // 디바운스와 달리 정해진 지연이 없어서 기기가 빠르면 바로 반영된다.
  // 카테고리도 같이 늦춰서, 목록이 늘 같은 검색어·카테고리 짝으로 그려지게 한다 (칩 선택 표시는 바로 바뀜)
  const deferredQuery = useDeferredValue(query);
  const deferredCategory = useDeferredValue(category);
  const searchIndex = useMemo(() => buildSearchIndex(stores), [stores]);
  const matchedStores = useMemo(
    () => searchStores(stores, searchIndex, deferredQuery),
    [stores, searchIndex, deferredQuery],
  );
  const trimmedQuery = deferredQuery.trim();
  // 공백이나 기호만 쳤으면 검색하지 않은 것으로 본다 (거를 글자가 없어서)
  const hasQuery = hasSearchKeyword(deferredQuery);
  const visibleStores = useMemo(
    () =>
      deferredCategory === ALL
        ? matchedStores
        : matchedStores.filter((store) => store.category === deferredCategory),
    [matchedStores, deferredCategory],
  );
  const selectedStore =
    visibleStores.find((store) => store.id === selectedId) ?? null;

  // 최근 리뷰 카드로 열었을 때 상세에서 스크롤할 리뷰. 누를 때마다 새 객체라 같은 리뷰를 다시 눌러도 다시 스크롤한다.
  // 목록·지도로 열면 비운다
  const [focusRequest, setFocusRequest] = useState<ReviewFocusRequest | null>(
    null,
  );
  // 상세를 닫을 때 포커스를 돌려줄 최근 리뷰 카드. 목록·지도로 열었으면 null이고 그 매장 카드로 돌아간다
  const returnReviewIdRef = useRef<string | null>(null);

  // 매장을 고르면 지도 이동과 함께 상세(PC 왼쪽 패널, 모바일 바텀 시트)를 연다.
  // 모바일에서 뒤로 가기를 누르면 사이트를 벗어나지 않고 상세만 닫히도록 기록을 하나 쌓는다.
  const openDetail = useCallback(
    (id: string, reviewId: string | null = null) => {
      setSelectedId(id);
      setFocusRequest(reviewId ? { storeId: id, reviewId } : null);
      returnReviewIdRef.current = reviewId;
      if (isDetailOpen) return;
      window.history.pushState({ storeDetail: true }, '');
      setIsDetailOpen(true);
    },
    [isDetailOpen],
  );

  // 목록 카드와 지도 마커는 매장 id만 넘긴다
  const openStore = useCallback((id: string) => openDetail(id), [openDetail]);

  const closeDetail = useCallback(() => {
    if (!isDetailOpen) return;
    setIsDetailOpen(false);
    if (window.history.state?.storeDetail) window.history.back();
    // 닫으면 상세를 연 카드(최근 리뷰 카드나 매장 카드)로 포커스를 돌려준다
    const returnReviewId = returnReviewIdRef.current;
    const selector = returnReviewId
      ? `[${RECENT_REVIEW_ATTRIBUTE}="${CSS.escape(returnReviewId)}"]`
      : `#store-${selectedId} button`;
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(selector)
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

  // 카테고리나 검색어를 바꾸면 새 목록을 처음부터 보여 준다
  const handleCategoryChange = useCallback((next: CategoryFilter) => {
    setCategory(next);
    setSelectedId(null);
    listScrollRef.current?.scrollTo({ top: 0 });
  }, []);

  const handleQueryChange = (next: string) => {
    // 검색은 늘 전체에서 시작한다. 고른 카테고리에 결과가 없으면 0곳 칩만 남아 어색해서다.
    // 검색한 뒤에 칩을 누르면 그 안에서 다시 좁힐 수 있다
    if (!hasSearchKeyword(query) && hasSearchKeyword(next)) setCategory(ALL);
    setQuery(next);
    setSelectedId(null);
    listScrollRef.current?.scrollTo({ top: 0 });
  };

  // 목록을 다시 그리지 않아도 될 때는 같은 값을 넘기도록 memo해 둔다 (StoreList가 memo라서)
  const matchedCount = matchedStores.length;
  const emptyState = useMemo(
    () =>
      !hasQuery ? (
        <p>이 카테고리에는 아직 매장이 없어요.</p>
      ) : matchedCount > 0 ? (
        // 검색 결과는 있는데 고른 카테고리에 없을 때
        <>
          <p>
            {deferredCategory}에는 ‘{trimmedQuery}’에 맞는 매장이 없어요.
          </p>
          <button
            type="button"
            onClick={() => handleCategoryChange(ALL)}
            className="hover:border-accent-500 hover:text-accent-700 cursor-pointer rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors"
          >
            전체에서 {matchedCount}곳 보기
          </button>
        </>
      ) : (
        <>
          <p>‘{trimmedQuery}’에 맞는 매장이 없어요.</p>
          <p className="text-xs text-zinc-400">
            식권을 쓸 수 있는 곳인데 목록에 없다면 알려 주세요.
          </p>
          <ReportLink />
        </>
      ),
    [
      hasQuery,
      matchedCount,
      deferredCategory,
      trimmedQuery,
      handleCategoryChange,
    ],
  );

  // 지도에서 마커를 누르면 목록의 해당 매장이 목록 맨 위에 오도록 스크롤한다.
  // scrollIntoView는 바깥 화면까지 같이 스크롤할 수 있어서 목록 영역만 직접 스크롤한다.
  const handleSelectFromMap = useCallback(
    (id: string) => {
      openStore(id);
      const list = listScrollRef.current;
      const card = document.getElementById(`store-${id}`);
      if (!list || !card) return;
      const top =
        list.scrollTop +
        card.getBoundingClientRect().top -
        list.getBoundingClientRect().top;
      list.scrollTo({ top, behavior: 'smooth' });
    },
    [openStore],
  );

  const detail = (store: Store, closeStyle: CloseStyle) => (
    <StoreDetail
      store={store}
      titleId={detailTitleId}
      closeStyle={closeStyle}
      onClose={closeDetail}
      onReviewTotalChange={handleReviewTotalChange}
      focusRequest={focusRequest}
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
            <StoreSearch
              value={query}
              onChange={handleQueryChange}
              resultCount={hasQuery ? matchedStores.length : null}
            />
            <CategoryChips
              total={matchedStores.length}
              counts={countByCategory(matchedStores, category)}
              selected={category}
              onChange={handleCategoryChange}
            />
          </div>

          <div
            ref={listScrollRef}
            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
            {/* 검색하거나 카테고리를 고르면 매장 찾기에 집중하도록 숨긴다.
                없애지 않고 숨기기만 해서, 돌아올 때 다시 불러오거나 목록이 밀리지 않게 한다 */}
            <RecentReviews
              stores={stores}
              hidden={hasQuery || deferredCategory !== ALL}
              refreshKey={recentRefreshKey}
              onSelect={openDetail}
            />
            <StoreList
              stores={visibleStores}
              reviewCounts={reviewCounts}
              emptyState={emptyState}
              selectedId={selectedStore?.id ?? null}
              onSelect={openStore}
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
