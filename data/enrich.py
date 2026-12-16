"""stores.csv(직접 정리한 식권 사용처)를 카카오 로컬 API로 채워 stores.json을 만든다.

실행: 프로젝트 폴더에서 `uv run python data/enrich.py`
- 찾은 매장 → web/src/data/stores.json (화면에서 바로 읽는다)
- 자동으로 못 찾은 매장 → data/needs_review.json

못 찾은 매장 처리 방법 (CSV에서):
1. 카카오맵에서 찾아 kakao_place_url에 링크를 넣는다 → 장소 번호로 정확히 찾는다.
2. 카카오 검색 API에 아예 없는 매장(구청 안 카페 등)은 category 칸에 화면 카테고리를 직접 적는다
   → 도로명 주소로 건물 좌표를 받아 등록한다. 링크가 있으면 그 링크를 쓴다.
"""

import csv
import json
import math
import os
import re
import sys
import time
from pathlib import Path

import requests
from dotenv import load_dotenv

DATA_DIR = Path(__file__).parent
CSV_PATH = DATA_DIR / "stores.csv"
# 화면(web)이 바로 읽는 위치에 쓴다
OUTPUT_PATH = DATA_DIR.parent / "web" / "src" / "data" / "stores.json"
REVIEW_PATH = DATA_DIR / "needs_review.json"

KAKAO_KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
KAKAO_ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json"

# 기준점: 청년취업사관학교 은평캠퍼스 (서울 은평구 은평로 245)
CAMPUS_LNG = "126.935146036648"
CAMPUS_LAT = "37.6011001183175"
EARTH_RADIUS_M = 6_371_000
SEARCH_RADIUS_M = 2000

# 도보 속도: 시속 4km = 분당 약 67m
WALK_METERS_PER_MINUTE = 67
# 직선거리를 실제 걷는 거리로 어림하는 우회 계수. 도시에서는 보통 1.2~1.4배이고, 신호 대기까지 생각해 1.3으로 둔다.
WALK_DETOUR_FACTOR = 1.3


# 화면 필터에 쓸 카테고리 값. 화면 코드와 같은 값을 써야 한다.
class Category:
    KOREAN = "한식"
    CHINESE = "중식"
    JAPANESE = "일식"
    WESTERN = "양식"
    ASIAN = "아시안"
    SNACK = "분식"
    FAST_FOOD = "패스트푸드"
    CHICKEN = "치킨"
    CAFE = "카페·디저트"
    CONVENIENCE = "편의점"
    GROCERY = "장보기"
    ETC = "기타"


ALL_CATEGORIES = {value for name, value in vars(Category).items() if name.isupper()}


# 카카오 category_name의 두 번째 값(음식점 > ○○)을 화면 카테고리로 바꾸는 표
RESTAURANT_CATEGORY_MAP = {
    "한식": Category.KOREAN,
    "중식": Category.CHINESE,
    "일식": Category.JAPANESE,
    "양식": Category.WESTERN,
    "아시아음식": Category.ASIAN,
    "분식": Category.SNACK,
    "패스트푸드": Category.FAST_FOOD,
    "치킨": Category.CHICKEN,
    "카페": Category.CAFE,
    "간식": Category.CAFE,
    "샤브샤브": Category.KOREAN,
    "퓨전요리": Category.KOREAN,
    "구내식당": Category.KOREAN,
}

# 카카오 category_name이 "가정,생활 > ○○"일 때 장보기로 묶을 두 번째 값
GROCERY_SUBCATEGORIES = ("식품판매", "슈퍼마켓")

# 카카오 category_group_code
GROUP_CAFE = "CE7"
GROUP_CONVENIENCE = "CS2"
GROUP_MART = "MT1"


def to_category(place: dict) -> str:
    group_code = place.get("category_group_code", "")
    parts = [part.strip() for part in place.get("category_name", "").split(">")]

    if group_code == GROUP_CAFE:
        return Category.CAFE
    if group_code == GROUP_CONVENIENCE:
        return Category.CONVENIENCE
    if group_code == GROUP_MART:
        return Category.GROCERY

    if len(parts) >= 2 and parts[0] == "음식점":
        return RESTAURANT_CATEGORY_MAP.get(parts[1], Category.ETC)
    if len(parts) >= 2 and parts[0] == "가정,생활" and parts[1] in GROCERY_SUBCATEGORIES:
        return Category.GROCERY
    return Category.ETC


def address_key(address: str) -> str:
    """주소에서 시·구를 떼고 공백을 없앤 비교용 값.

    "서울특별시 은평구 은평로 16길 9" → "은평로16길9"
    "서울 은평구 녹번동 79-2"       → "녹번동79-2"
    """
    without_spaces = re.sub(r"\s+", "", address)
    return re.sub(r"^.*?[구군]", "", without_spaces, count=1)


def is_same_address(csv_address: str, place: dict) -> bool:
    csv_key = address_key(csv_address)
    road_key = address_key(place.get("road_address_name", ""))
    jibun_key = address_key(place.get("address_name", ""))

    if csv_key in (road_key, jibun_key):
        return True

    # "은평로18길"처럼 건물 번호 없이 적은 주소는 앞부분만 맞으면 같은 곳으로 본다
    has_building_number = re.search(r"\d+(-\d+)?$", csv_key) is not None
    if not has_building_number and csv_key:
        return road_key.startswith(csv_key)
    return False


# 이름 비교에서 뺄 말. 지점명·동네 이름이 겹친다고 같은 가게로 보면 안 된다.
# 예: "주식회사럭키유통그룹녹번"과 "스타벅스 녹번역점"은 "녹번"만 겹친다.
NAME_NOISE_WORDS = ("주식회사", "은평구청", "은평", "녹번역", "녹번", "구청", "역점", "본점", "지점")


def normalize_name(name: str) -> str:
    """이름 비교용: 공백·괄호·기호와 동네·지점 표현을 빼고 소문자로."""
    normalized = re.sub(r"[\s()&·.,'-]", "", name).lower()
    for word in NAME_NOISE_WORDS:
        normalized = normalized.replace(word, "")
    return normalized


def has_similar_name(csv_name: str, kakao_name: str, min_common: int = 2) -> bool:
    """두 이름이 2글자 이상 이어진 부분을 함께 갖고 있으면 비슷하다고 본다.

    "카페요아정"과 "요거트아이스크림의정석"처럼 줄임말은 못 잡지만,
    같은 건물의 전혀 다른 가게("달떡볶이" ↔ "빽다방")를 걸러 내는 용도로는 충분하다.
    """
    a = normalize_name(csv_name)
    b = normalize_name(kakao_name)
    for start in range(len(a) - min_common + 1):
        if a[start:start + min_common] in b:
            return True
    return False


def build_queries(name: str, road_address: str) -> list[str]:
    """검색어 후보. 앞에서부터 차례로 시도한다."""
    cleaned = re.sub(r"\s+", " ", re.sub(r"[()]", " ", name)).strip()
    before_paren = name.split("(")[0].strip()
    first_word = cleaned.split(" ")[0]

    queries = []
    for query in (cleaned, before_paren, first_word, road_address):
        if query and query not in queries:
            queries.append(query)
    return queries


def search_keyword(api_key: str, query: str) -> list[dict]:
    response = requests.get(
        KAKAO_KEYWORD_URL,
        headers={"Authorization": f"KakaoAK {api_key}"},
        params={
            "query": query,
            "x": CAMPUS_LNG,
            "y": CAMPUS_LAT,
            "radius": SEARCH_RADIUS_M,
            "sort": "distance",
            "size": 15,
        },
        timeout=5,
    )
    response.raise_for_status()
    return response.json().get("documents", [])


def search_address(api_key: str, address: str) -> dict | None:
    """도로명 주소로 건물 좌표를 찾는다. 카카오에 장소 등록이 안 된 매장에 쓴다."""
    response = requests.get(
        KAKAO_ADDRESS_URL,
        headers={"Authorization": f"KakaoAK {api_key}"},
        params={"query": address},
        timeout=5,
    )
    response.raise_for_status()
    documents = response.json().get("documents", [])
    return documents[0] if documents else None


def distance_from_campus(lat: float, lng: float) -> int:
    """학원까지 직선거리(미터). 카카오 검색 결과의 distance와 같은 방식이다."""
    lat1, lng1 = math.radians(float(CAMPUS_LAT)), math.radians(float(CAMPUS_LNG))
    lat2, lng2 = math.radians(lat), math.radians(lng)
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return round(2 * EARTH_RADIUS_M * math.asin(math.sqrt(a)))


def walk_minutes_for(distance: int) -> int:
    return max(1, math.ceil(distance * WALK_DETOUR_FACTOR / WALK_METERS_PER_MINUTE))


def place_id_from_url(url: str) -> str | None:
    match = re.search(r"(\d+)/?$", url.strip())
    return match.group(1) if match else None


def find_place(api_key: str, row: dict) -> tuple[dict | None, list[dict]]:
    """CSV 한 줄에 맞는 카카오 장소를 찾는다. (찾은 장소, 참고용 후보들)"""
    wanted_id = place_id_from_url(row["kakao_place_url"]) if row["kakao_place_url"] else None
    candidates: list[dict] = []

    for query_index, query in enumerate(build_queries(row["name"], row["road_address"])):
        places = search_keyword(api_key, query)
        time.sleep(0.1)  # API를 너무 몰아서 부르지 않게
        candidates.extend(places)

        # 첫 검색어(매장 이름 전체)는 카카오가 이름으로 찾아 준 결과라 주소만 맞으면 믿는다.
        # 그 뒤의 대체 검색어(첫 단어, 주소)는 같은 건물의 다른 가게가 걸릴 수 있어 이름도 확인한다.
        is_fallback_query = query_index > 0

        for place in places:
            if wanted_id:
                if place["id"] == wanted_id:
                    return place, []
                continue
            if not is_same_address(row["road_address"], place):
                continue
            if is_fallback_query and not has_similar_name(row["name"], place["place_name"]):
                continue
            return place, []

    return None, candidates[:5]


def to_store(row: dict, place: dict) -> dict:
    distance = int(place["distance"]) if place.get("distance") else None
    walk_minutes = walk_minutes_for(distance) if distance is not None else None

    return {
        "id": place["id"],
        "name": row["name"],
        "kakaoName": place["place_name"],
        "category": row["category"] or to_category(place),
        "categoryDetail": place.get("category_name", ""),
        "roadAddress": place.get("road_address_name") or place.get("address_name", ""),
        "addressDetail": row["address_detail"] or None,
        "lat": float(place["y"]),
        "lng": float(place["x"]),
        "distance": distance,
        "walkMinutes": walk_minutes,
        "placeUrl": place["place_url"].replace("http://", "https://", 1),
        "recommendedMenu": None,
    }


def to_manual_store(row: dict, address: dict, index: int) -> dict:
    """카카오 장소 검색에 없는 매장: 주소 좌표와 CSV 값으로 만든다."""
    lat = float(address["y"])
    lng = float(address["x"])
    distance = distance_from_campus(lat, lng)
    place_id = place_id_from_url(row["kakao_place_url"]) if row["kakao_place_url"] else None
    road_address = address.get("road_address") or {}

    return {
        # 카카오 장소 번호가 없으면 CSV 줄 번호로 만든다 (화면 목록의 key로 쓰기 때문에 유일해야 한다)
        "id": place_id or f"manual-{index}",
        "name": row["name"],
        "kakaoName": None,
        "category": row["category"],
        "categoryDetail": None,
        "roadAddress": road_address.get("address_name") or address.get("address_name", ""),
        "addressDetail": row["address_detail"] or None,
        "lat": lat,
        "lng": lng,
        "distance": distance,
        "walkMinutes": walk_minutes_for(distance),
        "placeUrl": row["kakao_place_url"].strip().replace("http://", "https://", 1) or None,
        "recommendedMenu": None,
    }


def to_review_item(row: dict, candidates: list[dict]) -> dict:
    return {
        "name": row["name"],
        "roadAddress": row["road_address"],
        "candidates": [
            {
                "kakaoName": place["place_name"],
                "roadAddress": place.get("road_address_name", ""),
                "address": place.get("address_name", ""),
                "placeUrl": place["place_url"].replace("http://", "https://", 1),
            }
            for place in candidates
        ],
    }


def main() -> None:
    load_dotenv(DATA_DIR.parent / ".env")
    api_key = os.getenv("KAKAO_REST_KEY")
    if not api_key:
        sys.exit(".env에 KAKAO_REST_KEY가 없어요.")

    with CSV_PATH.open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))

    # 빈 칸이 None으로 들어오는 경우를 빈 문자열로 맞추고, 앞뒤 공백을 정리한다
    for row in rows:
        for column in ("name", "road_address", "address_detail", "kakao_place_url", "category"):
            row[column] = (row.get(column) or "").strip()
        if row["category"] and row["category"] not in ALL_CATEGORIES:
            sys.exit(f"{row['name']}: category '{row['category']}'는 없는 값이에요. 가능한 값: {sorted(ALL_CATEGORIES)}")

    stores: list[dict] = []
    needs_review: list[dict] = []
    seen_ids: set[str] = set()

    for index, row in enumerate(rows, start=1):
        try:
            place, candidates = find_place(api_key, row)
        except requests.RequestException as error:
            print(f"[{index}/{len(rows)}] 오류 {row['name']}: {error}")
            needs_review.append(to_review_item(row, []))
            continue

        if place is None and row["category"]:
            address = search_address(api_key, row["road_address"])
            if address is not None:
                store = to_manual_store(row, address, index)
                stores.append(store)
                print(f"[{index}/{len(rows)}] 주소로 등록 {row['name']} ({store['category']}, {store['distance']}m)")
                continue

        if place is None:
            print(f"[{index}/{len(rows)}] 확인 필요 {row['name']}")
            needs_review.append(to_review_item(row, candidates))
            continue

        if place["id"] in seen_ids:
            print(f"[{index}/{len(rows)}] 중복 {row['name']} → {place['place_name']} (이미 다른 줄과 같은 장소)")
            needs_review.append(to_review_item(row, [place]))
            continue

        seen_ids.add(place["id"])
        store = to_store(row, place)
        stores.append(store)
        print(f"[{index}/{len(rows)}] 찾음 {row['name']} → {place['place_name']} ({store['category']}, {store['distance']}m)")

    stores.sort(key=lambda store: store["distance"] if store["distance"] is not None else math.inf)

    OUTPUT_PATH.write_text(json.dumps(stores, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    REVIEW_PATH.write_text(json.dumps(needs_review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print()
    print(f"찾음 {len(stores)}곳 → {OUTPUT_PATH.name}")
    print(f"확인 필요 {len(needs_review)}곳 → {REVIEW_PATH.name}")

    category_counts: dict[str, int] = {}
    for store in stores:
        category_counts[store["category"]] = category_counts.get(store["category"], 0) + 1
    print("카테고리별:", category_counts)

    etc_details = sorted({store["categoryDetail"] for store in stores if store["category"] == Category.ETC})
    if etc_details:
        print("'기타'로 분류된 카카오 분류 (필요하면 RESTAURANT_CATEGORY_MAP에 추가):")
        for detail in etc_details:
            print(f"  - {detail}")


if __name__ == "__main__":
    main()
