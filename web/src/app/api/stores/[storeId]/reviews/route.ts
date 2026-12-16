import { z } from 'zod';
import {
  REVIEW_CURSOR_PARAM,
  REVIEW_FORM_FIELD,
  REVIEW_PAGE_SIZE,
  type ReviewListResponse,
  type ReviewResponse,
} from '@/lib/reviews';
import {
  MESSAGE,
  authorNameSchema,
  REVIEW_PUBLIC_COLUMNS,
  STORE_IDS,
  bodySchema,
  errorResponse,
  fetchPublicReview,
  logError,
  passwordSchema,
  readPhotoFiles,
  readText,
  reviewRowSchema,
  toPhotoParams,
  toReview,
} from '@/lib/server/review-api';
import {
  processPhoto,
  removePhotoFiles,
  uploadPhotos,
} from '@/lib/server/photos';
import { hashPassword, isSameSecret } from '@/lib/server/secrets';
import { REVIEW_TABLE, getSupabase } from '@/lib/server/supabase';

type Context = { params: Promise<{ storeId: string }> };

// 커서: 이전 묶음의 마지막 리뷰 (작성 시각, id). 화면은 내용을 몰라도 되게 base64url로 감싼다.
// 작성 시각이 같은 리뷰가 있어도 빠지거나 겹치지 않게 id로 한 번 더 정렬한다.
const cursorSchema = z.object({
  createdAt: z.iso.datetime({ offset: true }),
  id: z.uuid(),
});
type Cursor = z.infer<typeof cursorSchema>;

const encodeCursor = (cursor: Cursor) =>
  Buffer.from(JSON.stringify(cursor)).toString('base64url');

const decodeCursor = (value: string): Cursor | null => {
  try {
    const parsed = cursorSchema.safeParse(
      JSON.parse(Buffer.from(value, 'base64url').toString('utf8')),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

// GET /api/stores/:storeId/reviews?cursor=... → 그 매장의 공개 리뷰를 최신순으로 REVIEW_PAGE_SIZE개씩
export async function GET(request: Request, { params }: Context) {
  const { storeId } = await params;
  if (!STORE_IDS.has(storeId)) {
    return errorResponse(404, MESSAGE.STORE_NOT_FOUND);
  }

  const cursorParam = new URL(request.url).searchParams.get(
    REVIEW_CURSOR_PARAM,
  );
  const cursor = cursorParam === null ? null : decodeCursor(cursorParam);
  if (cursorParam !== null && !cursor) {
    return errorResponse(400, MESSAGE.INVALID_INPUT);
  }

  const supabase = getSupabase();
  if (!supabase) return errorResponse(503, MESSAGE.UNAVAILABLE);

  let query = supabase
    .from(REVIEW_TABLE)
    .select(REVIEW_PUBLIC_COLUMNS)
    .eq('store_id', storeId)
    .is('hidden_at', null);
  if (cursor) {
    // 마지막 리뷰보다 오래된 것: 작성 시각이 이전이거나, 같으면 id가 더 작은 것
    query = query.or(
      `created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`,
    );
  }
  // 하나 더 가져와서 다음 묶음이 있는지 안다
  const pageQuery = query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(REVIEW_PAGE_SIZE + 1);

  // 전체 개수는 첫 묶음에서만 센다
  const countQuery = cursor
    ? null
    : supabase
        .from(REVIEW_TABLE)
        .select('id', { count: 'exact', head: true })
        .eq('store_id', storeId)
        .is('hidden_at', null);

  const [page, count] = await Promise.all([pageQuery, countQuery]);
  if (page.error || count?.error) {
    logError('[reviews:list]', page.error ?? count?.error);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }

  const rows = z.array(reviewRowSchema).safeParse(page.data ?? []);
  if (!rows.success) {
    logError('[reviews:list] unexpected row shape', rows.error);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }

  const hasMore = rows.data.length > REVIEW_PAGE_SIZE;
  const pageRows = rows.data.slice(0, REVIEW_PAGE_SIZE);
  const last = pageRows.at(-1);

  return Response.json(
    {
      reviews: pageRows.map((row) => toReview(supabase, row)),
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.created_at, id: last.id })
          : null,
      total: count ? (count.count ?? 0) : null,
    } satisfies ReviewListResponse,
    // 새 리뷰가 바로 보여야 해서 캐시하지 않는다
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const createReviewSchema = z.object({
  entryCode: z.string().trim().min(1),
  authorName: authorNameSchema,
  body: bodySchema,
  password: passwordSchema,
});

// POST /api/stores/:storeId/reviews (multipart/form-data) → 리뷰 작성
export async function POST(request: Request, { params }: Context) {
  const { storeId } = await params;
  if (!STORE_IDS.has(storeId)) {
    return errorResponse(404, MESSAGE.STORE_NOT_FOUND);
  }

  const supabase = getSupabase();
  const entryCode = process.env.REVIEW_ENTRY_CODE;
  if (!supabase || !entryCode) return errorResponse(503, MESSAGE.UNAVAILABLE);

  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, MESSAGE.INVALID_INPUT);

  const parsed = createReviewSchema.safeParse({
    entryCode: readText(form, REVIEW_FORM_FIELD.ENTRY_CODE),
    authorName: readText(form, REVIEW_FORM_FIELD.AUTHOR_NAME),
    body: readText(form, REVIEW_FORM_FIELD.BODY),
    password: readText(form, REVIEW_FORM_FIELD.PASSWORD),
  });
  if (!parsed.success) return errorResponse(400, MESSAGE.INVALID_INPUT);
  const input = parsed.data;
  const photos = readPhotoFiles(form, REVIEW_FORM_FIELD.PHOTOS);
  if ('error' in photos) return errorResponse(400, photos.error);

  // 입장 코드는 사진 처리보다 먼저 확인한다 (틀리면 아무것도 저장하지 않는다)
  // 환경 변수에 붙여 넣다가 생긴 앞뒤 공백 때문에 맞는 코드가 거절되지 않게 양쪽 다 다듬는다
  if (!isSameSecret(input.entryCode, entryCode.trim())) {
    return errorResponse(403, MESSAGE.WRONG_ENTRY_CODE);
  }

  const processed = await Promise.all(photos.files.map(processPhoto)).catch(
    () => null,
  );
  if (!processed) return errorResponse(400, MESSAGE.INVALID_PHOTO);

  // 사진 파일을 먼저 올리고, 리뷰·사진 행은 DB 함수 하나로 한 번에 저장한다.
  // DB 저장이 실패하면 올린 파일을 지워서 주인 없는 사진이 남지 않게 한다.
  let uploadedPaths: string[] = [];
  try {
    const uploaded = await uploadPhotos(supabase, storeId, processed);
    uploadedPaths = uploaded.map((photo) => photo.path);

    const { data: reviewId, error } = await supabase.rpc('create_review', {
      p_store_id: storeId,
      p_author_name: input.authorName,
      p_body: input.body,
      p_password_hash: await hashPassword(input.password),
      p_photos: toPhotoParams(uploaded),
    });
    if (error) throw error;
    // 여기부터는 리뷰가 사진과 함께 저장됐다. 아래에서 실패해도 사진 파일을 지우면 안 된다
    uploadedPaths = [];

    try {
      const review = await fetchPublicReview(
        supabase,
        z.string().parse(reviewId),
      );
      return Response.json({ review } satisfies ReviewResponse, {
        status: 201,
      });
    } catch (error) {
      logError('[reviews:create] saved but reload failed', error);
      return errorResponse(500, MESSAGE.SAVED_BUT_NOT_LOADED);
    }
  } catch (error) {
    logError('[reviews:create]', error);
    await removePhotoFiles(supabase, uploadedPaths);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }
}
