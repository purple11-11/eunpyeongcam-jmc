import { SEARCH_ALIASES } from './search-aliases';
import type { Store } from './stores';

// 매장 검색. 68곳이라 서버 없이 브라우저에서 바로 거른다.
// - 매장 이름, 카카오 매장 이름, 카테고리 이름에서 찾는다.
//   카카오 분류(칼국수·커피전문점 등)는 넣지 않는다: 메뉴로 찾으면 일부 가게만 나와 오해를 줘서, 메뉴·종류는 칩으로 거른다
// - 띄어쓰기와 기호는 빼고 비교한다 ("본죽 비빔밥" → "본죽&비빔밥 녹번점")
// - 자음만 치면 초성으로 찾는다 ("ㄱㅂㅊㄱ" → "김밥천국")
// - 자모로 풀어서 비교해, 한글을 조합하는 중간("김ㅂ", "김바")에도 결과가 끊기지 않는다
// - 별칭으로도 찾는다 ("서브웨이" → "써브웨이 은평구청점", search-aliases.ts)

const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
// 한 초성에 딸린 글자 수 (중성 21 × 종성 28)
const SYLLABLES_PER_INITIAL = 588;
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
// 받침 없음('')이 0번
const FINALS = [
  '',
  ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ',
];
// 한 중성에 딸린 글자 수 (종성 28)
const SYLLABLES_PER_MEDIAL = 28;
// 겹모음·겹받침은 키보드로 두 번 눌러 만들어서 낱자로 나눈다 ("고" 다음 "과", "갈" 다음 "갉")
const COMPOUND_JAMO: Record<string, string> = {
  ㅘ: 'ㅗㅏ',
  ㅙ: 'ㅗㅐ',
  ㅚ: 'ㅗㅣ',
  ㅝ: 'ㅜㅓ',
  ㅞ: 'ㅜㅔ',
  ㅟ: 'ㅜㅣ',
  ㅢ: 'ㅡㅣ',
  ㄳ: 'ㄱㅅ',
  ㄵ: 'ㄴㅈ',
  ㄶ: 'ㄴㅎ',
  ㄺ: 'ㄹㄱ',
  ㄻ: 'ㄹㅁ',
  ㄼ: 'ㄹㅂ',
  ㄽ: 'ㄹㅅ',
  ㄾ: 'ㄹㅌ',
  ㄿ: 'ㄹㅍ',
  ㅀ: 'ㄹㅎ',
  ㅄ: 'ㅂㅅ',
};
// 자음만으로 이루어진 검색어인지 (초성 검색)
const INITIALS_ONLY = /^[ㄱ-ㅎ]+$/;

// 소문자로 바꾸고 글자·숫자만 남긴다
export const normalizeSearchText = (value: string) =>
  value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

// 완성형 한글은 초성으로 바꾸고, 나머지 글자는 그대로 둔다 ("gs25김밥" → "gs25ㄱㅂ")
const toInitials = (value: string) =>
  Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    if (code < HANGUL_START || code > HANGUL_END) return char;
    return INITIALS[Math.floor((code - HANGUL_START) / SYLLABLES_PER_INITIAL)];
  }).join('');

const splitCompound = (jamo: string) => COMPOUND_JAMO[jamo] ?? jamo;

// 완성형 한글을 키보드로 누른 순서대로 낱자로 푼다 ("김밥" → "ㄱㅣㅁㅂㅏㅂ").
// 조합 중인 "김바"(ㄱㅣㅁㅂㅏ)도 "김밥"의 앞부분과 같아져서 입력하는 동안 결과가 이어진다
const toJamo = (value: string) =>
  Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    if (code < HANGUL_START || code > HANGUL_END) return splitCompound(char);
    const offset = code - HANGUL_START;
    const initial = INITIALS[Math.floor(offset / SYLLABLES_PER_INITIAL)];
    const medial =
      MEDIALS[
        Math.floor((offset % SYLLABLES_PER_INITIAL) / SYLLABLES_PER_MEDIAL)
      ];
    const final = FINALS[offset % SYLLABLES_PER_MEDIAL];
    return initial + splitCompound(medial) + splitCompound(final);
  }).join('');

// 별칭 사전도 비교할 수 있게 같은 방식으로 정리해 둔다
const NORMALIZED_ALIASES = Object.entries(SEARCH_ALIASES).map(
  ([term, aliases]) => ({
    term: normalizeSearchText(term),
    aliases: aliases.map(normalizeSearchText),
  }),
);

const aliasesFor = (text: string) =>
  NORMALIZED_ALIASES.filter(({ term }) => text.includes(term)).flatMap(
    ({ aliases }) => aliases,
  );

type SearchEntry = { jamo: string; initials: string };
export type SearchIndex = Map<string, SearchEntry>;

// 매장마다 비교할 글자를 미리 만들어 둔다 (입력할 때마다 다시 만들지 않게)
export const buildSearchIndex = (stores: Store[]): SearchIndex =>
  new Map(
    stores.map((store) => {
      // 별칭은 매장 이름(브랜드)에만 붙인다
      const names = [store.name, store.kakaoName ?? ''].map(
        normalizeSearchText,
      );
      const aliases = aliasesFor(names.join('|'));
      // 단어 경계를 넘어 잘못 이어 붙어 맞지 않게 사이에 구분자를 둔다
      const text = [
        ...names,
        normalizeSearchText(store.category),
        ...aliases,
      ].join('|');
      return [store.id, { jamo: toJamo(text), initials: toInitials(text) }];
    }),
  );

// 거를 글자가 있는 검색어인지. 공백이나 기호만 쳤으면 검색하지 않은 것으로 본다
export const hasSearchKeyword = (query: string) =>
  normalizeSearchText(query) !== '';

// 검색어에 맞는 매장만 돌려준다. 거를 글자가 없으면 그대로 돌려준다
export const searchStores = (
  stores: Store[],
  index: SearchIndex,
  query: string,
) => {
  const keyword = normalizeSearchText(query);
  if (!keyword) return stores;
  const byInitials = INITIALS_ONLY.test(keyword);
  const jamoKeyword = toJamo(keyword);
  return stores.filter((store) => {
    const entry = index.get(store.id);
    if (!entry) return false;
    return byInitials
      ? entry.initials.includes(keyword)
      : entry.jamo.includes(jamoKeyword);
  });
};
