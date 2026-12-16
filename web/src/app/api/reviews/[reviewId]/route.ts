import { z } from 'zod';
import {
  REVIEW_FORM_FIELD,
  REVIEW_LIMITS,
  type ReviewResponse,
} from '@/lib/reviews';
import {
  MESSAGE,
  authorNameSchema,
  OWNERSHIP,
  bodySchema,
  checkOwnership,
  errorResponse,
  fetchPublicReview,
  logError,
  photoFilesSchema,
  readText,
  readTexts,
  toPhotoParams,
} from '@/lib/server/review-api';
import {
  processPhoto,
  removePhotoFiles,
  uploadPhotos,
} from '@/lib/server/photos';
import { REVIEW_TABLE, getSupabase } from '@/lib/server/supabase';

type Context = { params: Promise<{ reviewId: string }> };

// 비밀번호는 작성 때 규칙(4자 이상)을 통과한 값이라, 확인할 때는 비어 있지만 않으면 된다
const passwordInputSchema = z
  .string()
  .min(1)
  .max(REVIEW_LIMITS.PASSWORD_MAX_LENGTH);

const ownershipError = (status: 'not-found' | 'wrong-password') =>
  status === OWNERSHIP.NOT_FOUND
    ? errorResponse(404, MESSAGE.REVIEW_NOT_FOUND)
    : errorResponse(403, MESSAGE.WRONG_PASSWORD);

const updateReviewSchema = z.object({
  password: passwordInputSchema,
  authorName: authorNameSchema,
  body: bodySchema,
  keepPhotoIds: z.array(z.uuid()),
  photos: photoFilesSchema,
});

// PATCH /api/reviews/:reviewId (multipart/form-data) → 비밀번호가 맞으면 내용과 사진을 고친다
// 사진: keepPhotoIds(남길 기존 사진, 순서대로) 뒤에 새 사진(photos)을 붙인 목록이 최종 사진이 된다
export async function PATCH(request: Request, { params }: Context) {
  const { reviewId } = await params;
  if (!z.uuid().safeParse(reviewId).success) {
    return errorResponse(404, MESSAGE.REVIEW_NOT_FOUND);
  }

  const supabase = getSupabase();
  if (!supabase) return errorResponse(503, MESSAGE.UNAVAILABLE);

  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, MESSAGE.INVALID_INPUT);

  const parsed = updateReviewSchema.safeParse({
    password: readText(form, REVIEW_FORM_FIELD.PASSWORD),
    authorName: readText(form, REVIEW_FORM_FIELD.AUTHOR_NAME),
    body: readText(form, REVIEW_FORM_FIELD.BODY),
    keepPhotoIds: readTexts(form, REVIEW_FORM_FIELD.KEEP_PHOTO_IDS),
    photos: form.getAll(REVIEW_FORM_FIELD.PHOTOS),
  });
  if (!parsed.success) return errorResponse(400, MESSAGE.INVALID_INPUT);
  const input = parsed.data;

  let uploadedPaths: string[] = [];
  try {
    const ownership = await checkOwnership(supabase, reviewId, input.password);
    if (ownership.status !== OWNERSHIP.OK) {
      return ownershipError(ownership.status);
    }
    const { storeId, photos: currentPhotos } = ownership.review;

    // 남길 사진은 이 리뷰의 사진이어야 하고, 같은 사진을 두 번 남길 수 없다
    const keptPhotos = [...new Set(input.keepPhotoIds)].map((id) =>
      currentPhotos.find((photo) => photo.id === id),
    );
    if (keptPhotos.some((photo) => photo === undefined)) {
      return errorResponse(400, MESSAGE.INVALID_INPUT);
    }
    if (keptPhotos.length + input.photos.length > REVIEW_LIMITS.PHOTOS_MAX) {
      return errorResponse(400, MESSAGE.TOO_MANY_PHOTOS);
    }

    const processed = await Promise.all(input.photos.map(processPhoto)).catch(
      () => null,
    );
    if (!processed) return errorResponse(400, MESSAGE.INVALID_PHOTO);

    const uploaded = await uploadPhotos(supabase, storeId, processed);
    uploadedPaths = uploaded.map((photo) => photo.path);

    const { error } = await supabase.rpc('update_review', {
      p_review_id: reviewId,
      p_author_name: input.authorName,
      p_body: input.body,
      p_photos: toPhotoParams([
        ...keptPhotos.filter((photo) => photo !== undefined),
        ...uploaded,
      ]),
    });
    if (error) throw error;

    // DB에서 빠진 기존 사진 파일은 저장소에서도 지운다
    const keptIds = new Set(input.keepPhotoIds);
    await removePhotoFiles(
      supabase,
      currentPhotos
        .filter((photo) => !keptIds.has(photo.id))
        .map((photo) => photo.path),
    );

    const review = await fetchPublicReview(supabase, reviewId);
    return Response.json({ review } satisfies ReviewResponse);
  } catch (error) {
    logError('[reviews:update]', error);
    await removePhotoFiles(supabase, uploadedPaths);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }
}

const deleteRequestSchema = z.object({ password: passwordInputSchema });

// DELETE /api/reviews/:reviewId  body: { password } → 비밀번호가 맞으면 리뷰와 사진을 지운다
export async function DELETE(request: Request, { params }: Context) {
  const { reviewId } = await params;
  if (!z.uuid().safeParse(reviewId).success) {
    return errorResponse(404, MESSAGE.REVIEW_NOT_FOUND);
  }

  const supabase = getSupabase();
  if (!supabase) return errorResponse(503, MESSAGE.UNAVAILABLE);

  const parsed = deleteRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return errorResponse(400, MESSAGE.INVALID_INPUT);

  try {
    const ownership = await checkOwnership(
      supabase,
      reviewId,
      parsed.data.password,
    );
    if (ownership.status !== OWNERSHIP.OK) {
      return ownershipError(ownership.status);
    }

    // 사진 행은 외래 키(on delete cascade)로 같이 지워진다
    const { error } = await supabase
      .from(REVIEW_TABLE)
      .delete()
      .eq('id', reviewId);
    if (error) throw error;

    // 리뷰는 이미 지워졌으니, 파일 삭제가 실패해도 성공으로 응답한다
    await removePhotoFiles(
      supabase,
      ownership.review.photos.map((photo) => photo.path),
    );
    return new Response(null, { status: 204 });
  } catch (error) {
    logError('[reviews:delete]', error);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }
}
