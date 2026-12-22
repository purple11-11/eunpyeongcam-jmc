# 🌱 은평캠 점메추

SeSAC 은평캠퍼스 1만 원 식권(비플페이) 사용처를 찾고 교육생끼리 **리뷰**를 나누는 웹 서비스

**👉 https://eunpyeongcam-jmc.vercel.app**

![은평캠 점메추 미리보기](https://eunpyeongcam-jmc.vercel.app/opengraph-image)

> SeSAC 은평캠퍼스 교육생이 만든 비공식 프로젝트로, SeSAC·비플페이와 관련 없습니다.

## 만든 이유

비플페이 앱의 사용처 목록으로는 점심 메뉴 고르기가 불편함

- 음식점과 카페가 "음식점/카페" 하나로 묶여 있어 종류별로 골라 보기 어려움
- 목록과 지도가 따로 있어 함께 보며 고르기 어려움
- 메뉴, 영업시간은 매장 이름을 따로 검색해야 확인 가능
- 1만 원 식권으로 뭘 먹을 수 있는지 같은 캠퍼스 사람들의 경험을 볼 곳이 없음

## 주요 기능

- **가까운 순 목록**: 카테고리, 도보 시간과 거리, 주소
- **매장 검색**: 이름으로 찾기
  - 초성(ㄱㅂㅊㄱ → 김밥천국), 다른 표기(서브웨이 → 써브웨이)도 지원
  - 목록, 지도, 카테고리 숫자가 함께 바뀜
- **카테고리 필터**: 카테고리별 매장 수 표시
- **지도 연동**: 목록에서 고르면 지도 이동, 지도에서 고르면 목록 스크롤
- **매장 상세**: PC는 왼쪽 패널, 모바일은 바텀 시트로 표시
- **카카오맵 바로가기**: 메뉴, 영업시간 확인
- **리뷰**: 이름, 내용, 사진 최대 3장
  - 목록 카드에 매장별 리뷰 수 표시
  - 목록 위에 **최근 리뷰** 5개. 누르면 그 리뷰로 바로 이동
  - 캠퍼스에 공유한 "등록 코드"가 있어야 작성 가능 (로그인 없음)
  - 작성할 때 입력한 비밀번호로 수정, 삭제
  - 20개씩 불러오고 "더 보기"로 이어서 보기
- **매장 제보**: 빠진 매장이나 바뀐 정보를 구글 폼으로 접수

## 화면

PC: 왼쪽 목록, 오른쪽 지도. 매장을 고르면 왼쪽에 상세와 리뷰

| 목록과 지도 | 매장 상세와 리뷰 |
|:---:|:---:|
| <img src="docs/images/desktop-list.webp" alt="왼쪽에 검색창, 카테고리 칩, 최근 리뷰, 매장 목록이 있고 오른쪽에 지도가 보이는 PC 화면" width="420"> | <img src="docs/images/desktop-reviews.webp" alt="왼쪽 패널에 매장 상세와 리뷰가 보이고 지도에 매장이 표시된 PC 화면" width="420"> |

모바일: 위에 지도, 아래 목록. 매장을 고르면 바텀 시트로 상세와 리뷰

| 목록과 지도 | 매장 상세와 리뷰 | 리뷰 쓰기 |
|:---:|:---:|:---:|
| <img src="docs/images/mobile-list.webp" alt="지도 아래 검색창, 카테고리 칩, 최근 리뷰, 가까운 순 매장 목록" width="260"> | <img src="docs/images/mobile-reviews.webp" alt="매장 상세 바텀 시트와 사진이 있는 리뷰 목록" width="260"> | <img src="docs/images/mobile-review-form.webp" alt="이름, 내용, 사진, 등록 코드, 비밀번호를 입력하는 리뷰 폼" width="260"> |

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 데이터 수집 | Python 3.14, uv, requests, 카카오 로컬 API |
| 웹 | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| 지도 | 카카오맵 JavaScript API (react-kakao-maps-sdk) |
| 리뷰 저장 | Supabase (Postgres, Storage), Next.js Route Handler |
| 사진 처리 | sharp (서버), Canvas (브라우저에서 업로드 전 축소) |
| 데이터 검증 | zod |
| 배포·분석 | Vercel (함수 지역 서울), Vercel Firewall, Vercel Web Analytics |
| 코드 품질 | ESLint, Prettier |

## 구조

```
data/stores.csv           직접 정리한 사용처 목록 (이름, 도로명 주소, 상세 주소)
   │  uv run python data/enrich.py   ← 카카오 로컬 API로 좌표·분류·거리·링크 보강
   ▼
web/src/data/stores.json  화면이 읽는 매장 데이터
   │  빌드할 때 zod로 형식 검증 (틀리면 빌드 실패)
   ▼
web/                      Next.js → Vercel 배포
```

- 매장 정보는 자주 바뀌지 않아 요청마다 API를 부르지 않고 빌드 때 미리 생성 (정적 페이지)
- 리뷰만 서버 API를 거쳐 Supabase에 저장

```
브라우저
   │  /api/... 요청
   ▼
Next.js Route Handler     Vercel 함수, 서울 지역
   │  등록 코드·비밀번호 확인, 사진 변환
   │  비밀 키로 접속
   ▼
Supabase                  Postgres·Storage, 서울 지역
                          reviews, review_photos 테이블 + review-photos 버킷
```

- 브라우저는 Supabase에 직접 접속하지 않음 (비밀 키는 서버에만)
- 테이블은 RLS를 켜고 정책을 두지 않아 서버의 비밀 키로만 접근 가능
- 전체 스키마: `web/supabase/schema.sql`

## 만들며 고민한 것

### 지도와 장소 데이터: 카카오

장소 검색 API 비교 (2026년 12월, 각 공식 문서 기준)

| | 카카오 로컬 ✅ | 네이버 지역 검색 | 구글 Places (Nearby Search) |
|---|---|---|---|
| 위치 기준 반경 검색 | 최대 20km | 위치 지정 불가 | 최대 50km |
| 거리순 정렬 | 지원 | 미지원 (정확도순, 리뷰순) | 지원 |
| 응답에 중심까지 거리 | 포함 | 없음 | 없음 |
| 한 번에 받는 결과 | 15개 (최대 45페이지) | 최대 5개 | 최대 20개 |
| 시작 조건 | 카카오 개발자 앱 등록 | 네이버 개발자 앱 등록 | 결제 사용 설정 필요 |

- 학원 좌표 기준 반경 검색, 거리순 정렬 지원 (응답에 거리 포함)
- "음식점 > 한식 > 국밥" 수준의 세부 분류 → 비플페이 분류를 화면용 카테고리로 재분류
- 장소 페이지 링크 제공 → 메뉴, 영업시간은 카카오맵으로 연결
- 로컬 API와 카카오맵이 같은 좌표 체계라 검색 결과를 지도에 바로 사용

### 도보 시간

- 직선거리 × 1.3(우회 계수) ÷ 분당 67m로 계산
  - 처음엔 직선거리로만 계산해 실제보다 짧게 나와서 우회 계수를 추가

### 리뷰

로그인 없이 쓰되, 캠퍼스 밖의 스팸과 남의 글 수정을 막는 데 초점

| 고민 | 선택 |
|---|---|
| 아무나 쓰면 스팸 | 캠퍼스에만 공유한 **등록 코드**가 있어야 작성 (서버에서 비교, 브라우저에 저장된 코드는 틀리면 삭제) |
| 로그인 없이 내 글 관리 | 작성할 때 정한 **비밀번호**로 수정·삭제 (scrypt로 해시해서 저장) |
| 비밀번호 마구 대입 | 5번 틀리면 15분 잠금. DB 함수가 행을 잠근 뒤 세어서 동시 요청으로도 못 넘김 |
| 등록 코드 마구 대입 | Vercel Firewall에서 쓰기 요청을 IP당 1분 20번으로 제한 |
| 저장 버튼 두 번, 응답 유실 후 재전송 | 요청마다 `Idempotency-Key`를 보내 같은 요청은 한 번만 저장 |
| 지운 글도 데이터 | 실제로 지우지 않고 `deleted_at`만 기록 (소프트 삭제). 수정하며 뺀 사진도 같음 |
| 사진 용량, 위치 정보 | 브라우저에서 줄여 올리고, 서버에서 회전 보정·1280px·WebP로 바꾸며 EXIF(촬영 위치 등) 제거 |
| 응답이 느림 | Vercel 함수 기본 지역(미국 동부)을 Supabase와 같은 서울로 바꿔 리뷰 조회 약 1.8초 → 0.1초 |

### 검색

매장이 70곳 안팎이라 서버를 거치지 않고 브라우저에서 바로 찾음

| 고민 | 선택 |
|---|---|
| 띄어쓰기, 기호 차이 | 공백과 기호를 빼고 비교 ("본죽 비빔밥" → "본죽&비빔밥 녹번점") |
| 한글 입력 중 결과 끊김 | 자모로 풀어 비교 ("김바" = ㄱㅣㅁㅂㅏ가 "김밥"의 앞부분과 같음) |
| 같은 가게, 다른 표기 | 브랜드 단위 별칭 사전 (`web/src/lib/search-aliases.ts`) |
| 메뉴로 찾기 | 넣지 않음. 메뉴 정보가 없어 일부 가게만 나와 오해를 줌 → 종류는 카테고리로 |
| 입력할 때마다 목록·지도 다시 그리기 | `useDeferredValue`와 `memo`로 그리기를 늦춤. 디바운스와 달리 고정 지연이 없음. 입력 처리 시간 p90 50ms → 4ms |

### 매장 매칭

비플페이와 카카오의 매장 이름이 달라 `enrich.py`가 아래 순서로 매칭

1. 카카오맵 링크가 있으면 장소 번호로 조회
2. 이름을 정리해 검색 후, 주소가 같고 이름이 비슷한 결과만 채택
3. 검색되지 않는 매장은 도로명 주소로 건물 좌표 조회
4. 그래도 못 찾으면 `data/needs_review.json`에 모아 직접 확인

## 로컬에서 실행하기

```bash
cd web
pnpm install
cp .env.example .env.local
pnpm dev
```

`.env.local` 설정

| 환경 변수 | 설명 |
|---|---|
| `NEXT_PUBLIC_KAKAO_JS_KEY` | 카카오 JavaScript 키 (카카오 개발자 콘솔에 실행 주소 등록 필요) |
| `NEXT_PUBLIC_REPORT_FORM_URL` | 매장 제보 구글 폼 주소 (비우면 제보 버튼 숨김) |
| `SUPABASE_URL` | Supabase 프로젝트 주소 (서버 전용) |
| `SUPABASE_SECRET_KEY` | Supabase 비밀 키 `sb_secret_...` (서버 전용, `NEXT_PUBLIC_` 금지) |
| `REVIEW_ENTRY_CODE` | 리뷰 등록 코드 (서버 전용) |

리뷰를 쓰려면 Supabase 프로젝트를 만들고 SQL Editor에서 `web/supabase/schema.sql`을 실행

- 테이블, 함수, 권한과 사진용 공개 버킷 `review-photos`까지 생성
- Supabase 변수가 없으면 리뷰 영역만 오류로 표시되고 나머지는 정상 동작

커밋 전 확인: `pnpm lint && pnpm format:check && pnpm build`

## 매장 추가하기

- **매장 정보** (`stores.csv`): 매장 이름, 주소
- **스크립트** (`enrich.py`, 카카오 로컬 API): 좌표, 카테고리, 학원까지 거리, 카카오맵 링크

1. 제보 폼 응답(구글 시트) 확인
2. `data/stores.csv`에 매장 이름과 주소 추가
3. 루트 `.env`에 `KAKAO_REST_KEY` 설정 후 스크립트 실행 (처음 한 번은 `uv sync`)
   ```bash
   uv run python data/enrich.py
   ```
4. `web/src/data/stores.json` 생성 확인, 못 찾은 매장은 `data/needs_review.json` 확인
5. 커밋, 푸시 → Vercel 재배포 (매장 수, 지도 점, 공유 이미지 함께 갱신)
6. 카톡 공유 이미지가 갱신되지 않으면 카카오 공유 디버거에서 캐시 초기화

## 앞으로 할 일

- ~~**2차**: 매장별 사용자 리뷰(글, 사진)~~ 완료
- **3차**: ~~매장 검색~~ 완료, T map 보행자 경로로 실제 도보 시간, 메뉴판 사진

## 출처와 라이선스

이 저장소의 코드와 매장 데이터는 공부와 포트폴리오 목적으로 공개합니다.
허락 없이 복제, 재배포, 상업적으로 이용할 수 없습니다. 참고하고 싶으시면 [이슈](https://github.com/purple11-11/eunpyeongcam-jmc/issues)로 편하게 말씀해 주세요.

© 2026 purple11-11. All rights reserved.

- 매장 위치·분류·장소 링크: [카카오 로컬 API](https://developers.kakao.com/docs/latest/ko/local/common), 지도: 카카오맵
- 🌱 아이콘: [Google Noto Emoji](https://github.com/googlefonts/noto-emoji)(Apache 2.0)의 새싹 이모지에서 흙을 지워 사용
- 공유 이미지 글꼴: [Pretendard](https://github.com/orioncactus/pretendard)(SIL OFL 1.1), 라이선스 전문은 `web/src/assets/fonts/OFL.txt`
