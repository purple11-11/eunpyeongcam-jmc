// 리뷰에서 화면과 서버가 같이 쓰는 값. 서버 비밀 정보는 여기 두지 않는다.

export const REVIEW_LIMITS = {
  AUTHOR_NAME_MAX_LENGTH: 20,
  BODY_MAX_LENGTH: 500,
  PHOTOS_MAX: 3,
  PASSWORD_MIN_LENGTH: 4,
  PASSWORD_MAX_LENGTH: 64,
  // 브라우저에서 줄인 뒤 한 장의 최대 크기. Vercel 함수 요청 한도(4.5MB) 안에 3장이 들어가게 잡았다
  PHOTO_MAX_BYTES: 1_400_000,
  // 사진 긴 변의 최대 픽셀
  PHOTO_MAX_EDGE: 1280,
} as const;

// API 요청 폼(multipart)의 필드 이름
export const REVIEW_FORM_FIELD = {
  ENTRY_CODE: 'entryCode',
  AUTHOR_NAME: 'authorName',
  BODY: 'body',
  PASSWORD: 'password',
  // 새로 올리는 사진 파일들
  PHOTOS: 'photos',
  // 수정할 때 남겨 둘 기존 사진 id들 (보여 줄 순서대로)
  KEEP_PHOTO_IDS: 'keepPhotoIds',
} as const;

export type ReviewPhoto = {
  id: string;
  url: string;
  width: number;
  height: number;
};

// 화면에 내려 주는 리뷰. 비밀번호 해시 같은 내부 값은 넣지 않는다.
export type Review = {
  id: string;
  authorName: string;
  body: string;
  photos: ReviewPhoto[];
  createdAt: string;
  // 수정한 적 없으면 null
  editedAt: string | null;
};

// 리뷰 목록은 최신순으로 나눠서 가져온다
export const REVIEW_PAGE_SIZE = 20;
// 다음 묶음을 가져올 때 붙이는 쿼리 이름 (?cursor=...)
export const REVIEW_CURSOR_PARAM = 'cursor';

export type ReviewListResponse = {
  reviews: Review[];
  // 다음 묶음을 가져올 때 그대로 돌려보내는 값. 더 없으면 null
  nextCursor: string | null;
  // 첫 묶음(커서 없이 요청)에만 담는 이 매장의 전체 리뷰 수
  total: number | null;
};
export type ReviewResponse = { review: Review };
// 매장 id → 공개 리뷰 수. 리뷰가 없는 매장은 빠진다
export type ReviewCountsResponse = { counts: Record<string, number> };

// 목록 위 '최근 리뷰'에 보여 줄 개수
export const RECENT_REVIEW_LIMIT = 5;
// 최근 리뷰 한 줄. 어느 매장 리뷰인지 알아야 해서 매장 id를 같이 내려 준다 (사진은 상세에서만 본다)
export type RecentReview = Pick<
  Review,
  'id' | 'authorName' | 'body' | 'createdAt'
> & {
  storeId: string;
};
export type RecentReviewsResponse = { reviews: RecentReview[] };
// 리뷰 작성 요청마다 브라우저가 만들어 보내는 id를 담는 헤더.
// 응답이 끊겨 같은 요청을 다시 보내도 서버가 처음 만든 리뷰를 돌려줘서, 리뷰가 두 번 생기지 않는다
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

// 실패하면 화면에 그대로 보여 줄 문장을 내려 준다
export type ApiErrorResponse = { message: string };
