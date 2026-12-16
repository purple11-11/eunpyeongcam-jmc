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

// 비밀번호를 MAX_FAILURES번 틀리면 그 리뷰의 수정·삭제를 MINUTES분 동안 막는다 (DB 함수 record_password_failure와 같은 값)
export const PASSWORD_LOCK = { MAX_FAILURES: 5, MINUTES: 15 } as const;

export const MESSAGE = {
  UNAVAILABLE: '지금은 리뷰 기능을 쓸 수 없어요. 잠시 뒤에 다시 시도해 주세요.',
  STORE_NOT_FOUND: '매장을 찾을 수 없어요.',
  REVIEW_NOT_FOUND: '이미 지워졌거나 없는 리뷰예요.',
  INVALID_INPUT: '입력한 내용을 다시 확인해 주세요.',
  TOO_MANY_PHOTOS: `사진은 ${REVIEW_LIMITS.PHOTOS_MAX}장까지 올릴 수 있어요.`,
  WRONG_ENTRY_CODE: '입장 코드가 맞지 않아요.',
  WRONG_PASSWORD: '비밀번호가 맞지 않아요.',
  INVALID_PHOTO: '사진을 읽을 수 없어요. 다른 사진으로 시도해 주세요.',
  PHOTO_REJECTED:
    '사진이 너무 크거나 사진 파일이 아니에요. 다른 사진으로 시도해 주세요.',
  PASSWORD_LOCKED: `비밀번호를 여러 번 틀려서 ${PASSWORD_LOCK.MINUTES}분 동안 잠겼어요. 잠시 뒤에 다시 시도해 주세요.`,
  // 저장은 끝났는데 저장된 리뷰를 다시 읽지 못했을 때. 다시 올리면 중복이 되니 새로고침을 안내한다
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
  position: z.number().int(),
  width: z.number().int(),
  height: z.number().int(),
});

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
export const REVIEW_PUBLIC_COLUMNS = `id, author_name, body, created_at, edited_at, ${REVIEW_PHOTO_TABLE} (id, path, position, width, height)`;

export const toReview = (supabase: SupabaseClient, row: ReviewRow): Review => ({
  id: row.id,
  authorName: row.author_name,
  body: row.body,
  photos: [...(row.review_photos ?? [])]
    .sort((a, b) => a.position - b.position)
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
    .single();
  if (error) throw error;
  return toReview(supabase, reviewRowSchema.parse(data));
};

const ownedReviewSchema = z.object({
  store_id: z.string(),
  password_hash: z.string(),
  password_failures: z.number().int(),
  password_locked_until: z.string().nullable(),
  review_photos: z
    .array(
      photoRowSchema.pick({ id: true, path: true, width: true, height: true }),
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

// 수정·삭제 전에 비밀번호를 확인한다. 숨겨진 리뷰는 없는 리뷰로 본다.
// 비밀번호를 계속 넣어 보는 것을 막으려고, 틀린 횟수를 리뷰마다 세서 잠근다.
export const checkOwnership = async (
  supabase: SupabaseClient,
  reviewId: string,
  password: string,
): Promise<
  | { status: typeof OWNERSHIP.OK; review: OwnedReview }
  | { status: OwnershipFailure }
> => {
  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select(
      `store_id, password_hash, password_failures, password_locked_until, ${REVIEW_PHOTO_TABLE} (id, path, width, height)`,
    )
    .eq('id', reviewId)
    .is('hidden_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { status: OWNERSHIP.NOT_FOUND };

  const row = ownedReviewSchema.parse(data);
  // 잠겨 있으면 비밀번호를 확인하지 않는다 (맞는 비밀번호도 잠금이 풀린 뒤에 확인)
  if (
    row.password_locked_until !== null &&
    new Date(row.password_locked_until).getTime() > Date.now()
  ) {
    return { status: OWNERSHIP.LOCKED };
  }
  if (!(await verifyPassword(password, row.password_hash))) {
    const { data: locked, error: failureError } = await supabase.rpc(
      'record_password_failure',
      { p_review_id: reviewId },
    );
    if (failureError) throw failureError;
    return {
      status: locked === true ? OWNERSHIP.LOCKED : OWNERSHIP.WRONG_PASSWORD,
    };
  }
  // 맞히면 틀린 횟수를 처음부터 다시 센다
  if (row.password_failures > 0 || row.password_locked_until !== null) {
    const { error: resetError } = await supabase
      .from(REVIEW_TABLE)
      .update({ password_failures: 0, password_locked_until: null })
      .eq('id', reviewId);
    if (resetError) throw resetError;
  }
  return {
    status: OWNERSHIP.OK,
    review: { storeId: row.store_id, photos: row.review_photos ?? [] },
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
