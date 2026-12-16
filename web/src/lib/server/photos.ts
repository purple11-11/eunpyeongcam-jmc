import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { REVIEW_LIMITS } from '@/lib/reviews';
import { REVIEW_PHOTO_BUCKET } from './supabase';

const PHOTO_CONTENT_TYPE = 'image/webp';
const PHOTO_EXTENSION = 'webp';

type ProcessedPhoto = { data: Buffer; width: number; height: number };
export type UploadedPhoto = { path: string; width: number; height: number };

// 올라온 사진을 다시 그려서 저장한다.
// - rotate(): 휴대폰 사진의 회전 정보(EXIF)를 실제 방향에 반영한다
// - sharp는 메타데이터를 따로 지시하지 않으면 버린다 → 촬영 위치(GPS), 기기 정보가 지워진다
// - 긴 변을 1280px 안으로 줄이고 WebP로 바꿔 용량을 줄인다
// 사진이 아닌 파일이면 sharp가 오류를 던진다.
export const processPhoto = async (file: File): Promise<ProcessedPhoto> => {
  const input = Buffer.from(await file.arrayBuffer());
  const { data, info } = await sharp(input)
    .rotate()
    .resize({
      width: REVIEW_LIMITS.PHOTO_MAX_EDGE,
      height: REVIEW_LIMITS.PHOTO_MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

// 처리한 사진을 저장소에 올린다. 중간에 실패하면 이미 올린 사진을 지우고 오류를 던진다.
export const uploadPhotos = async (
  supabase: SupabaseClient,
  storeId: string,
  photos: ProcessedPhoto[],
): Promise<UploadedPhoto[]> => {
  const uploaded: UploadedPhoto[] = [];
  try {
    for (const photo of photos) {
      const path = `${storeId}/${randomUUID()}.${PHOTO_EXTENSION}`;
      const { error } = await supabase.storage
        .from(REVIEW_PHOTO_BUCKET)
        .upload(path, photo.data, { contentType: PHOTO_CONTENT_TYPE });
      if (error) throw error;
      uploaded.push({ path, width: photo.width, height: photo.height });
    }
    return uploaded;
  } catch (error) {
    await removePhotoFiles(
      supabase,
      uploaded.map((photo) => photo.path),
    );
    throw error;
  }
};

// 저장소 파일 삭제. 실패해도 기록만 남긴다 (DB에서 이미 빠진 사진이라 화면에는 안 보인다)
export const removePhotoFiles = async (
  supabase: SupabaseClient,
  paths: string[],
) => {
  if (paths.length === 0) return;
  const { error } = await supabase.storage
    .from(REVIEW_PHOTO_BUCKET)
    .remove(paths);
  if (error) console.error('[reviews:photos] remove failed', error.message);
};
