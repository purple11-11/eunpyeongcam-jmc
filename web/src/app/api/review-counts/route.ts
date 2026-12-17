import { z } from 'zod';
import type { ReviewCountsResponse } from '@/lib/reviews';
import {
  MESSAGE,
  STORE_IDS,
  errorResponse,
  logError,
} from '@/lib/server/review-api';
import { REVIEW_TABLE, getSupabase } from '@/lib/server/supabase';

// Supabase는 한 번에 최대 1000줄까지 돌려줘서 그 단위로 나눠 읽는다
const PAGE_SIZE = 1000;

const rowSchema = z.object({ store_id: z.string() });

// GET /api/review-counts → 매장별 공개 리뷰 수. 리뷰가 하나도 없는 매장은 빠진다.
// 리뷰가 수백 개 수준이라 store_id만 읽어서 여기서 센다. 수만 개로 늘면 DB 함수(group by)로 옮긴다.
export async function GET() {
  const supabase = getSupabase();
  if (!supabase) return errorResponse(503, MESSAGE.UNAVAILABLE);

  const counts: Record<string, number> = {};
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(REVIEW_TABLE)
      .select('store_id')
      .is('hidden_at', null)
      .is('deleted_at', null)
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) {
      logError('[reviews:counts]', error);
      return errorResponse(500, MESSAGE.SERVER_ERROR);
    }

    const rows = z.array(rowSchema).safeParse(data ?? []);
    if (!rows.success) {
      logError('[reviews:counts] unexpected row shape', rows.error);
      return errorResponse(500, MESSAGE.SERVER_ERROR);
    }
    for (const { store_id: storeId } of rows.data) {
      // 지금 목록에 없는 매장(빠진 매장)의 리뷰는 세지 않는다
      if (STORE_IDS.has(storeId)) counts[storeId] = (counts[storeId] ?? 0) + 1;
    }
    if (rows.data.length < PAGE_SIZE) break;
  }

  return Response.json(
    { counts } satisfies ReviewCountsResponse,
    // 리뷰 목록과 같이 새 리뷰가 바로 반영되게 캐시하지 않는다
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
