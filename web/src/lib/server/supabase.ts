import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const REVIEW_TABLE = 'reviews';
export const REVIEW_PHOTO_TABLE = 'review_photos';
export const REVIEW_PHOTO_BUCKET = 'review-photos';

let client: SupabaseClient | null = null;

// 비밀 키는 RLS를 건너뛰는 관리자 키라 서버에서만 쓴다.
// server-only를 import해 두어서, 실수로 브라우저 코드에서 불러오면 빌드가 실패한다.
// 환경 변수가 없으면 null을 돌려주고, 부르는 쪽에서 "리뷰를 쓸 수 없는 상태"로 처리한다.
export const getSupabase = (): SupabaseClient | null => {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) return null;

  client ??= createClient(url, secretKey, {
    // 로그인 세션을 쓰지 않는 서버 전용 클라이언트
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
};

export const getPhotoUrl = (supabase: SupabaseClient, path: string) =>
  supabase.storage.from(REVIEW_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
