import { z } from 'zod';
import { RECENT_REVIEW_LIMIT, type RecentReviewsResponse } from '@/lib/reviews';
import {
  MESSAGE,
  STORE_IDS,
  errorResponse,
  logError,
} from '@/lib/server/review-api';
import { REVIEW_TABLE, getSupabase } from '@/lib/server/supabase';

// 목록에서 빠진 매장의 리뷰를 걸러도 RECENT_REVIEW_LIMIT개가 남도록 넉넉히 읽는다
const FETCH_LIMIT = RECENT_REVIEW_LIMIT * 2;

const rowSchema = z.object({
  id: z.string(),
  store_id: z.string(),
  author_name: z.string(),
  body: z.string(),
  created_at: z.string(),
});

// GET /api/recent-reviews → 모든 매장의 공개 리뷰 중 최신 RECENT_REVIEW_LIMIT개
export async function GET() {
  const supabase = getSupabase();
  if (!supabase) return errorResponse(503, MESSAGE.UNAVAILABLE);

  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select('id, store_id, author_name, body, created_at')
    .is('hidden_at', null)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(FETCH_LIMIT);

  if (error) {
    logError('[reviews:recent]', error);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }

  const rows = z.array(rowSchema).safeParse(data ?? []);
  if (!rows.success) {
    logError('[reviews:recent] unexpected row shape', rows.error);
    return errorResponse(500, MESSAGE.SERVER_ERROR);
  }

  const reviews = rows.data
    .filter((row) => STORE_IDS.has(row.store_id))
    .slice(0, RECENT_REVIEW_LIMIT)
    .map((row) => ({
      id: row.id,
      storeId: row.store_id,
      authorName: row.author_name,
      body: row.body,
      createdAt: row.created_at,
    }));

  return Response.json(
    { reviews } satisfies RecentReviewsResponse,
    // 새 리뷰가 바로 보이게 캐시하지 않는다
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
