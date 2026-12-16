# 🌱 은평캠 점메추

SeSAC 은평캠퍼스 1만 원 식권(비플페이) 사용처를 **카테고리와 지도로** 모아 보는 웹 서비스

**👉 https://eunpyeongcam-jmc.vercel.app**

![은평캠 점메추 미리보기](https://eunpyeongcam-jmc.vercel.app/opengraph-image)

> SeSAC 은평캠퍼스 교육생이 만든 비공식 프로젝트로, SeSAC·비플페이와 관련 없습니다.

## 만든 이유

비플페이 앱의 사용처 목록으로는 점심 메뉴 고르기가 불편함

- 음식점과 카페가 "음식점/카페" 하나로 묶여 있어 종류별로 골라 보기 어려움
- 목록과 지도가 따로 있어 함께 보며 고르기 어려움
- 메뉴, 영업시간은 매장 이름을 따로 검색해야 확인 가능

## 주요 기능

- **가까운 순 목록**: 카테고리, 도보 시간과 거리, 주소
- **카테고리 필터**: 카테고리별 매장 수 표시
- **지도 연동**: 목록에서 고르면 지도 이동, 지도에서 고르면 목록 스크롤
- **카카오맵 바로가기**: 메뉴, 영업시간, 리뷰 확인
- **매장 제보**: 빠진 매장이나 바뀐 정보를 구글 폼으로 접수

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 데이터 수집 | Python 3.14, uv, requests, 카카오 로컬 API |
| 웹 | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| 지도 | 카카오맵 JavaScript API (react-kakao-maps-sdk) |
| 데이터 검증 | zod |
| 배포·분석 | Vercel, Vercel Web Analytics |
| 코드 품질 | ESLint, Prettier |

## 구조

```
data/stores.csv           직접 정리한 사용처 목록 (이름, 도로명 주소, 상세 주소)
   │  uv run python data/enrich.py   ← 카카오 로컬 API로 좌표·분류·거리·링크 보강
   ▼
web/src/data/stores.json  화면이 읽는 매장 데이터
   │  빌드할 때 zod로 형식 검증 (틀리면 빌드 실패)
   ▼
web/                      Next.js 정적 페이지 → Vercel 배포
```

- 서버, DB 없는 정적 사이트
- 매장 정보는 자주 바뀌지 않아 요청마다 API를 부르지 않고 빌드 때 미리 생성

## 기술 선택 이유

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

- **2차**: 매장별 사용자 리뷰(글, 사진), 메뉴판 사진
- **3차**: T map 보행자 경로로 실제 도보 시간, 매장 검색

## 출처와 라이선스

- 매장 위치·분류·장소 링크: [카카오 로컬 API](https://developers.kakao.com/docs/latest/ko/local/common), 지도: 카카오맵
- 🌱 아이콘: [Google Noto Emoji](https://github.com/googlefonts/noto-emoji)(Apache 2.0)의 새싹 이모지에서 흙을 지워 사용
- 공유 이미지 글꼴: [Pretendard](https://github.com/orioncactus/pretendard)(SIL OFL 1.1), 라이선스 전문은 `web/src/assets/fonts/OFL.txt`
