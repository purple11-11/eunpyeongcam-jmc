'use client';

import Image from 'next/image';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { formatNumber, formatReviewDate } from '@/lib/format';
import { ApiError, ENDPOINT, api, toErrorMessage } from '@/lib/api';
import { releaseFocus } from '@/lib/focus';
import {
  REVIEW_CURSOR_PARAM,
  type Review,
  type ReviewListResponse,
} from '@/lib/reviews';
import { ButtonLabel } from './button-label';
import { PasswordInput } from './password-input';
import { ReviewForm } from './review-form';

type StoreReviewsProps = {
  storeId: string;
  headingId: string;
  // 전체 리뷰 수가 정해지거나 바뀔 때 알려 준다 (목록 카드의 리뷰 수를 맞추는 용도)
  onTotalChange: (storeId: string, total: number) => void;
  // 열자마자 보여 줄 리뷰 (최근 리뷰 카드에서 들어왔을 때). 스크롤해서 잠깐 강조한다
  focusRequest: ReviewFocusRequest | null;
};

// 어느 매장의 어느 리뷰로 스크롤할지. 다른 매장 요청이면 무시한다
export type ReviewFocusRequest = { storeId: string; reviewId: string };

const LIST_ERROR_MESSAGE = '리뷰를 불러오지 못했어요.';

// 리뷰 하나를 찾을 때 쓰는 data 속성
const REVIEW_ID_ATTRIBUTE = 'data-review-id';
const HIGHLIGHT_DURATION_MS = 2000;

// 그 리뷰로 스크롤하고 배경을 잠깐 칠했다가 지운다. 상태 없이 DOM 애니메이션으로만 처리한다
const scrollToReview = (reviewId: string) => {
  const target = document.querySelector<HTMLElement>(
    `[${REVIEW_ID_ATTRIBUTE}="${CSS.escape(reviewId)}"]`,
  );
  if (!target) return;
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  target.scrollIntoView({
    block: 'center',
    behavior: reduceMotion ? 'auto' : 'smooth',
  });
  target.animate(
    [
      { backgroundColor: 'var(--color-accent-50)' },
      { backgroundColor: 'var(--color-accent-50)', offset: 0.6 },
      { backgroundColor: 'transparent' },
    ],
    { duration: HIGHLIGHT_DURATION_MS, easing: 'ease-out' },
  );
};

const LOAD_STATUS = {
  LOADING: 'loading',
  ERROR: 'error',
  READY: 'ready',
} as const;
type LoadStatus = (typeof LOAD_STATUS)[keyof typeof LOAD_STATUS];

// 매장 상세 안의 리뷰 영역. 매장이 바뀌면 부모가 key로 새로 만들어 상태를 초기화한다.
export const StoreReviews = ({
  storeId,
  headingId,
  onTotalChange,
  focusRequest,
}: StoreReviewsProps) => {
  const [status, setStatus] = useState<LoadStatus>(LOAD_STATUS.LOADING);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  // 이 매장의 전체 리뷰 수 (제목 옆 숫자). 첫 묶음에서 받고, 쓰고 지울 때 직접 더하고 뺀다
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const list = await api.get<ReviewListResponse | null>(
          ENDPOINT.STORE_REVIEWS(storeId),
          { signal: controller.signal },
        );
        const firstReviews = list?.reviews ?? [];
        setReviews(firstReviews);
        setTotal(list?.total ?? firstReviews.length);
        setNextCursor(list?.nextCursor ?? null);
        setStatus(LOAD_STATUS.READY);
      } catch (error) {
        if (controller.signal.aborted) return;
        setErrorMessage(toErrorMessage(error, LIST_ERROR_MESSAGE));
        setStatus(LOAD_STATUS.ERROR);
      }
    };
    load();
    return () => controller.abort();
  }, [storeId, reloadCount]);

  // 전체 리뷰 수가 정해지거나 바뀌면 목록 카드에도 알려 준다.
  // 쓰기·지우기는 요청이 끝난 뒤에 불려서, 그때의 최신 값으로 세도록 setTotal은 함수형으로 쓰고 여기서 한 번에 알린다
  useEffect(() => {
    if (status === LOAD_STATUS.READY) onTotalChange(storeId, total);
  }, [status, storeId, total, onTotalChange]);

  // 리뷰를 다 불러온 뒤에 스크롤한다. 요청이 새로 오거나(새 객체) 다시 불러왔을 때만 다시 돈다
  useEffect(() => {
    if (focusRequest?.storeId !== storeId || status !== LOAD_STATUS.READY) {
      return;
    }
    scrollToReview(focusRequest.reviewId);
  }, [focusRequest, storeId, status]);

  const handleRetry = () => {
    setStatus(LOAD_STATUS.LOADING);
    setReloadCount((count) => count + 1);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const list = await api.get<ReviewListResponse>(
        ENDPOINT.STORE_REVIEWS(storeId),
        { params: { [REVIEW_CURSOR_PARAM]: nextCursor } },
      );
      setReviews((current) => {
        // 이미 있는 리뷰는 다시 넣지 않는다 (방금 쓴 리뷰 등)
        const ids = new Set(current.map((review) => review.id));
        return [
          ...current,
          ...(list.reviews ?? []).filter((review) => !ids.has(review.id)),
        ];
      });
      setNextCursor(list.nextCursor ?? null);
    } catch {
      setLoadMoreError(true);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleCreated = (review: Review) => {
    setReviews((current) => [review, ...current]);
    setTotal((count) => count + 1);
    setIsWriting(false);
  };

  const handleUpdated = (updated: Review) =>
    setReviews((current) =>
      current.map((review) => (review.id === updated.id ? updated : review)),
    );

  const handleDeleted = (id: string) => {
    setReviews((current) => current.filter((review) => review.id !== id));
    setTotal((count) => Math.max(0, count - 1));
  };

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="text-base font-bold">
          리뷰
          {status === LOAD_STATUS.READY && total > 0 && (
            <span className="text-accent-700 ml-1 tabular-nums">
              {formatNumber(total)}
            </span>
          )}
        </h3>
        {!isWriting && status !== LOAD_STATUS.ERROR && (
          <button
            type="button"
            onClick={() => setIsWriting(true)}
            className="text-accent-700 hover:bg-accent-50 -mr-2 cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold transition-colors"
          >
            리뷰 쓰기
          </button>
        )}
      </div>

      {isWriting && (
        <div className="mt-3">
          <ReviewForm
            storeId={storeId}
            onSaved={handleCreated}
            onCancel={() => setIsWriting(false)}
          />
        </div>
      )}

      <div className="mt-3" aria-live="polite">
        {status === LOAD_STATUS.LOADING && (
          <p className="py-10 text-center text-sm text-zinc-500">
            리뷰를 불러오는 중이에요…
          </p>
        )}

        {status === LOAD_STATUS.ERROR && (
          <div className="rounded-xl bg-zinc-50 px-4 py-8 text-center">
            <p className="text-sm text-zinc-700">
              {errorMessage ?? LIST_ERROR_MESSAGE}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-3 cursor-pointer rounded-full border border-zinc-200 bg-white px-4 py-1.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
            >
              다시 시도
            </button>
          </div>
        )}

        {status === LOAD_STATUS.READY && reviews.length === 0 && !isWriting && (
          <div className="rounded-xl bg-zinc-50 px-4 py-10 text-center">
            <p className="text-sm font-medium text-zinc-700">
              아직 리뷰가 없어요
            </p>
            <p className="mt-1 text-[13px] text-zinc-500">
              첫 리뷰로 메뉴 조합과 사진을 남겨 주세요.
            </p>
          </div>
        )}

        {status === LOAD_STATUS.READY && reviews.length > 0 && (
          <ul className="divide-y divide-zinc-100">
            {reviews.map((review) => (
              <li key={review.id}>
                <ReviewItem
                  storeId={storeId}
                  review={review}
                  onUpdated={handleUpdated}
                  onDeleted={handleDeleted}
                />
              </li>
            ))}
          </ul>
        )}

        {status === LOAD_STATUS.READY && nextCursor && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={isLoadingMore}
              className="relative w-full cursor-pointer rounded-lg border border-zinc-200 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-default"
            >
              <ButtonLabel loading={isLoadingMore}>더 보기</ButtonLabel>
            </button>
            {loadMoreError && (
              <p role="alert" className="mt-2 text-sm text-red-600">
                리뷰를 더 불러오지 못했어요. 다시 눌러 주세요.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

type ReviewItemProps = {
  storeId: string;
  review: Review;
  onUpdated: (review: Review) => void;
  onDeleted: (id: string) => void;
};

// 리뷰 하나에서 지금 하고 있는 일
const ITEM_MODE = { VIEW: 'view', EDIT: 'edit', DELETE: 'delete' } as const;
type ItemMode = (typeof ITEM_MODE)[keyof typeof ITEM_MODE];

const ReviewItem = ({
  storeId,
  review,
  onUpdated,
  onDeleted,
}: ReviewItemProps) => {
  const passwordId = useId();
  const [mode, setMode] = useState<ItemMode>(ITEM_MODE.VIEW);
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    releaseFocus();
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await api.delete(ENDPOINT.REVIEW(review.id), { password });
      onDeleted(review.id);
    } catch (error) {
      // 이미 지워진 리뷰(404)도 목록에서 빼면 된다
      if (error instanceof ApiError && error.status === 404) {
        onDeleted(review.id);
        return;
      }
      setErrorMessage(toErrorMessage(error, '리뷰를 지우지 못했어요.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeDelete = () => {
    setMode(ITEM_MODE.VIEW);
    setPassword('');
    setErrorMessage(null);
  };

  if (mode === ITEM_MODE.EDIT) {
    return (
      <div className="py-4">
        <ReviewForm
          storeId={storeId}
          review={review}
          onSaved={(updated) => {
            onUpdated(updated);
            setMode(ITEM_MODE.VIEW);
          }}
          onCancel={() => setMode(ITEM_MODE.VIEW)}
        />
      </div>
    );
  }

  const actionClass =
    'cursor-pointer rounded-full px-2 py-1 text-xs transition-colors hover:bg-zinc-100 hover:text-zinc-800';

  return (
    // 강조 배경이 글자에 붙지 않게 양옆으로 살짝 넓혀 둔다 (평소엔 투명이라 보이지 않는다)
    <article
      {...{ [REVIEW_ID_ATTRIBUTE]: review.id }}
      className="-mx-3 scroll-my-4 rounded-xl px-3 py-4"
    >
      <div className="flex items-center justify-between gap-3 text-[13px] text-zinc-500">
        <p className="min-w-0 truncate">
          <span className="font-semibold text-zinc-800">
            {review.authorName}
          </span>
          <span aria-hidden="true"> · </span>
          <time dateTime={review.createdAt}>
            {formatReviewDate(review.createdAt)}
          </time>
          {review.editedAt !== null && <span> · 수정됨</span>}
        </p>
        {mode === ITEM_MODE.VIEW && (
          <div className="-mr-2 flex">
            <button
              type="button"
              onClick={() => setMode(ITEM_MODE.EDIT)}
              className={actionClass}
            >
              수정
            </button>
            <button
              type="button"
              onClick={() => setMode(ITEM_MODE.DELETE)}
              className={actionClass}
            >
              삭제
            </button>
          </div>
        )}
      </div>

      <p className="mt-2 text-[15px] leading-relaxed wrap-break-word whitespace-pre-line text-zinc-900">
        {review.body}
      </p>

      {review.photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {review.photos.map((photo, index) => (
            <li key={photo.id}>
              <a
                href={photo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="relative block aspect-square overflow-hidden rounded-lg bg-zinc-100"
              >
                <Image
                  src={photo.url}
                  alt={`리뷰 사진 ${index + 1} (새 창에서 크게 보기)`}
                  fill
                  unoptimized
                  className="object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}

      {mode === ITEM_MODE.DELETE && (
        <form onSubmit={handleDelete} className="mt-3 space-y-2">
          <label htmlFor={passwordId} className="sr-only">
            비밀번호
          </label>
          <div className="flex gap-2">
            <PasswordInput
              id={passwordId}
              required
              autoFocus
              placeholder="비밀번호"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              wrapperClassName="min-w-0 flex-1"
              className="focus:border-accent-600 focus:ring-accent-600/20 h-full w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2"
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="relative shrink-0 cursor-pointer rounded-lg bg-zinc-900 px-3 text-sm font-semibold text-white disabled:cursor-default"
            >
              <ButtonLabel loading={isSubmitting}>삭제</ButtonLabel>
            </button>
            <button
              type="button"
              onClick={closeDelete}
              className="shrink-0 cursor-pointer rounded-lg border border-zinc-200 px-3 text-sm text-zinc-700"
            >
              취소
            </button>
          </div>
          {errorMessage && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {errorMessage}
            </p>
          )}
        </form>
      )}
    </article>
  );
};
