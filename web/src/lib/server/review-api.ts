import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  REVIEW_LIMITS,
  type ApiErrorResponse,
  type Review,
} from '@/lib/reviews';
import { STORES } from '@/lib/stores';
import { verifyPassword } from './secrets';
import { REVIEW_PHOTO_TABLE, REVIEW_TABLE, getPhotoUrl } from './supabase';

export const STORE_IDS = new Set(STORES.map((store) => store.id));

// 실패 응답. 메시지는 화면에 그대로 보여 주는 문장이라 내부 정보(키 이름, DB 오류)를 넣지 않는다.
export const errorResponse = (status: number, message: string) =>
  Response.json({ message } satisfies ApiErrorResponse, { status });

// 비밀번호를 5번 시도하면 잠기는 시간. 횟수와 시간은 DB 함수 begin_password_attempt가 정하고, 이 값은 안내 문구용이다
const PASSWORD_LOCK_MINUTES = 15;

export const MESSAGE = {
  UNAVAILABLE: '지금은 리뷰 기능을 쓸 수 없어요. 잠시 뒤에 다시 시도해 주세요.',
  STORE_NOT_FOUND: '매장을 찾을 수 없어요.',
  REVIEW_NOT_FOUND: '이미 지워졌거나 없는 리뷰예요.',
  INVALID_INPUT: '입력한 내용을 다시 확인해 주세요.',
  TOO_MANY_PHOTOS: `사진은 ${REVIEW_LIMITS.PHOTOS_MAX}장까지 올릴 수 있어요.`,
  WRONG_ENTRY_CODE: '등록 코드가 맞지 않아요.',
  WRONG_PASSWORD: '비밀번호가 맞지 않아요.',
  INVALID_PHOTO: '사진을 읽을 수 없어요. 다른 사진으로 시도해 주세요.',
  PHOTO_REJECTED:
    '사진이 너무 크거나 사진 파일이 아니에요. 다른 사진으로 시도해 주세요.',
  PASSWORD_LOCKED: `비밀번호를 여러 번 틀려서 ${PASSWORD_LOCK_MINUTES}분 동안 잠겼어요. 잠시 뒤에 다시 시도해 주세요.`,
  // 저장은 끝났는데 저장된 리뷰를 다시 읽지 못했을 때
  SAVED_BUT_NOT_LOADED: '리뷰는 저장됐어요. 새로고침하면 보여요.',
  SERVER_ERROR: '잠시 문제가 생겼어요. 다시 시도해 주세요.',
} as const;

// 요청 폼 검사에 같이 쓰는 규칙
export const bodySchema = z
  .string()
  .trim()
  .min(1)
  .max(REVIEW_LIMITS.BODY_MAX_LENGTH);
export const authorNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(REVIEW_LIMITS.AUTHOR_NAME_MAX_LENGTH);
export const passwordSchema = z
  .string()
  .min(REVIEW_LIMITS.PASSWORD_MIN_LENGTH)
  .max(REVIEW_LIMITS.PASSWORD_MAX_LENGTH);
const photoFileSchema = z
  .instanceof(File)
  .refine((file) => file.size > 0 && file.size <= REVIEW_LIMITS.PHOTO_MAX_BYTES)
  .refine((file) => file.type.startsWith('image/'));

// 사진은 다른 칸과 따로 검사해서, 무엇이 문제인지 알려 주는 문장을 돌려준다
export const readPhotoFiles = (
  form: FormData,
  name: string,
): { files: File[] } | { error: string } => {
  const values = form.getAll(name);
  if (values.length > REVIEW_LIMITS.PHOTOS_MAX) {
    return { error: MESSAGE.TOO_MANY_PHOTOS };
  }
  const parsed = z.array(photoFileSchema).safeParse(values);
  return parsed.success
    ? { files: parsed.data }
    : { error: MESSAGE.PHOTO_REJECTED };
};

export const readText = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

export const readTexts = (form: FormData, name: string) =>
  form.getAll(name).filter((value) => typeof value === 'string');

// DB에서 읽은 행. 형식이 다르면(빈값·null 포함) 여기서 걸러 화면이 깨지지 않게 한다.
const photoRowSchema = z.object({
  id: z.string(),
  path: z.string(),
  // 지운 사진은 순서가 없다 (null)
  position: z.number().int().nullable(),
  width: z.number().int(),
  height: z.number().int(),
  deleted_at: z.string().nullable(),
});

// 리뷰를 고치다 뺀 사진은 지운 시각만 남아 있다. 화면과 수정 계산에서는 빼고 본다
const activePhotos = <T extends { deleted_at: string | null }>(
  photos: T[] | null,
) => (photos ?? []).filter((photo) => photo.deleted_at === null);

export const reviewRowSchema = z.object({
  id: z.string(),
  author_name: z.string(),
  body: z.string(),
  created_at: z.string(),
  edited_at: z.string().nullable(),
  review_photos: z.array(photoRowSchema).nullable(),
});
type ReviewRow = z.infer<typeof reviewRowSchema>;

// 화면에 내려 줄 열. 사진은 외래 키로 연결된 review_photos를 같이 가져온다.
export const REVIEW_PUBLIC_COLUMNS = `id, author_name, body, created_at, edited_at, ${REVIEW_PHOTO_TABLE} (id, path, position, width, height, deleted_at)`;

export const toReview = (supabase: SupabaseClient, row: ReviewRow): Review => ({
  id: row.id,
  authorName: row.author_name,
  body: row.body,
  photos: activePhotos(row.review_photos)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((photo) => ({
      id: photo.id,
      url: getPhotoUrl(supabase, photo.path),
      width: photo.width,
      height: photo.height,
    })),
  createdAt: row.created_at,
  editedAt: row.edited_at,
});

export const fetchPublicReview = async (
  supabase: SupabaseClient,
  reviewId: string,
) => {
  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select(REVIEW_PUBLIC_COLUMNS)
    .eq('id', reviewId)
    .is('hidden_at', null)
    .is('deleted_at', null)
    .single();
  if (error) throw error;
  return toReview(supabase, reviewRowSchema.parse(data));
};

const ownedReviewSchema = z.object({
  store_id: z.string(),
  password_hash: z.string(),
  review_photos: z
    .array(
      photoRowSchema.pick({
        id: true,
        path: true,
        width: true,
        height: true,
        deleted_at: true,
      }),
    )
    .nullable(),
});
export type OwnedReview = {
  storeId: string;
  photos: { id: string; path: string; width: number; height: number }[];
};

export const OWNERSHIP = {
  OK: 'ok',
  NOT_FOUND: 'not-found',
  WRONG_PASSWORD: 'wrong-password',
  LOCKED: 'locked',
} as const;
type OwnershipFailure = Exclude<
  (typeof OWNERSHIP)[keyof typeof OWNERSHIP],
  typeof OWNERSHIP.OK
>;

export const ownershipErrorResponse = (status: OwnershipFailure) => {
  switch (status) {
    case OWNERSHIP.NOT_FOUND:
      return errorResponse(404, MESSAGE.REVIEW_NOT_FOUND);
    case OWNERSHIP.LOCKED:
      return errorResponse(429, MESSAGE.PASSWORD_LOCKED);
    case OWNERSHIP.WRONG_PASSWORD:
      return errorResponse(403, MESSAGE.WRONG_PASSWORD);
  }
};

// DB 함수 begin_password_attempt가 돌려주는 값
const PASSWORD_ATTEMPT = {
  ALLOWED: 'allowed',
  LAST: 'last',
  LOCKED: 'locked',
  NOT_FOUND: 'not_found',
} as const;
const passwordAttemptSchema = z.enum([
  PASSWORD_ATTEMPT.ALLOWED,
  PASSWORD_ATTEMPT.LAST,
  PASSWORD_ATTEMPT.LOCKED,
  PASSWORD_ATTEMPT.NOT_FOUND,
]);

// 수정·삭제 전에 비밀번호를 확인한다. 숨기거나 지운 리뷰는 없는 리뷰로 본다.
// 비밀번호를 계속 넣어 보는 것을 막으려고, 확인하기 "전에" DB에서 시도 한 번을 센다.
// (확인 뒤에 세면 동시에 보낸 요청들이 모두 잠금 검사를 통과해 버린다)
export const checkOwnership = async (
  supabase: SupabaseClient,
  reviewId: string,
  password: string,
): Promise<
  | { status: typeof OWNERSHIP.OK; review: OwnedReview }
  | { status: OwnershipFailure }
> => {
  const { data: attemptData, error: attemptError } = await supabase.rpc(
    'begin_password_attempt',
    { p_review_id: reviewId },
  );
  if (attemptError) throw attemptError;
  const attempt = passwordAttemptSchema.parse(attemptData);
  if (attempt === PASSWORD_ATTEMPT.NOT_FOUND) {
    return { status: OWNERSHIP.NOT_FOUND };
  }
  if (attempt === PASSWORD_ATTEMPT.LOCKED) return { status: OWNERSHIP.LOCKED };

  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select(
      `store_id, password_hash, ${REVIEW_PHOTO_TABLE} (id, path, width, height, deleted_at)`,
    )
    .eq('id', reviewId)
    .is('hidden_at', null)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { status: OWNERSHIP.NOT_FOUND };

  const row = ownedReviewSchema.parse(data);
  if (!(await verifyPassword(password, row.password_hash))) {
    // 이번이 마지막 시도였으면 이제 잠겼다고 알려 준다
    return {
      status:
        attempt === PASSWORD_ATTEMPT.LAST
          ? OWNERSHIP.LOCKED
          : OWNERSHIP.WRONG_PASSWORD,
    };
  }

  // 맞히면 시도 횟수와 잠금을 처음으로 되돌린다
  const { error: resetError } = await supabase
    .from(REVIEW_TABLE)
    .update({ password_failures: 0, password_locked_until: null })
    .eq('id', reviewId);
  if (resetError) throw resetError;

  return {
    status: OWNERSHIP.OK,
    review: {
      storeId: row.store_id,
      photos: activePhotos(row.review_photos).map(
        ({ id, path, width, height }) => ({ id, path, width, height }),
      ),
    },
  };
};

// Supabase 오류는 Error 인스턴스가 아니라 { message } 객체라 둘 다 처리한다
export const logError = (label: string, error: unknown) =>
  console.error(
    label,
    typeof error === 'object' && error !== null && 'message' in error
      ? error.message
      : error,
  );

// DB 함수(create_review, update_review)에 넘길 사진 목록
// 남긴 기존 사진은 id를 같이 넘겨서 수정 뒤에도 같은 id를 쓰게 한다 (새 사진은 id 없이 → DB가 만든다)
export const toPhotoParams = (
  photos: { id?: string; path: string; width: number; height: number }[],
) =>
  photos.map(({ id, path, width, height }) =>
    id === undefined ? { path, width, height } : { id, path, width, height },
  );
