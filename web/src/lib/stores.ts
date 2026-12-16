import { z } from 'zod';
import rawStores from '@/data/stores.json';

// data/enrich.py의 Category와 같은 값이어야 한다. 순서는 화면의 필터 칩 순서다.
export const CATEGORY = {
  KOREAN: '한식',
  CHINESE: '중식',
  JAPANESE: '일식',
  WESTERN: '양식',
  ASIAN: '아시안',
  SNACK: '분식',
  FAST_FOOD: '패스트푸드',
  CHICKEN: '치킨',
  CAFE: '카페·디저트',
  CONVENIENCE: '편의점',
  GROCERY: '장보기',
  ETC: '기타',
} as const;

export type Category = (typeof CATEGORY)[keyof typeof CATEGORY];

export const CATEGORY_ORDER = Object.values(CATEGORY);

// 기준점: 청년취업사관학교 은평캠퍼스 (서울 은평구 은평로 245)
export const CAMPUS = {
  name: '은평캠퍼스',
  lat: 37.6011001183175,
  lng: 126.935146036648,
} as const;

const storeSchema = z.object({
  id: z.string(),
  name: z.string(),
  kakaoName: z.string().nullable(),
  category: z.enum(CATEGORY_ORDER),
  categoryDetail: z.string().nullable(),
  roadAddress: z.string(),
  addressDetail: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  distance: z.number().int().nonnegative(),
  walkMinutes: z.number().int().positive(),
  placeUrl: z.url().nullable(),
  recommendedMenu: z.string().nullable(),
});

export type Store = z.infer<typeof storeSchema>;

// stores.json 형식이 틀리면 빌드할 때 바로 실패해서 잘못된 데이터가 배포되지 않는다.
export const STORES: Store[] = z.array(storeSchema).parse(rawStores);
