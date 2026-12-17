'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { CustomOverlayMap, Map, useKakaoLoader } from 'react-kakao-maps-sdk';
import { CAMPUS, type Store } from '@/lib/stores';

const KAKAO_JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

// 카카오 지도 확대 수준: 숫자가 작을수록 가깝게 보인다. 4면 학원 주변 500m 정도가 한 화면에 들어온다.
const INITIAL_LEVEL = 4;

const MAP_ERROR_MESSAGE =
  '지도를 불러오지 못했어요. 목록에서 매장 정보를 확인해 주세요.';

type StoreMapProps = {
  stores: Store[];
  selectedStore: Store | null;
  onSelect: (id: string) => void;
};

// 검색어를 칠 때마다 지도 점을 다시 그리지 않도록 memo한다 (받는 값이 그대로면 건너뜀)
export const StoreMap = memo(function StoreMap(props: StoreMapProps) {
  // 키가 없으면(환경 변수 NEXT_PUBLIC_KAKAO_JS_KEY 미설정) 지도 로드 실패와 같은 안내를 보여 준다
  if (!KAKAO_JS_KEY) {
    return <MapMessage>{MAP_ERROR_MESSAGE}</MapMessage>;
  }
  return <KakaoStoreMap appkey={KAKAO_JS_KEY} {...props} />;
});

const KakaoStoreMap = ({
  appkey,
  stores,
  selectedStore,
  onSelect,
}: StoreMapProps & { appkey: string }) => {
  const [loading, error] = useKakaoLoader({ appkey });
  const [map, setMap] = useState<kakao.maps.Map | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // 목록에서 매장을 고르면 지도를 그 매장으로 부드럽게 옮긴다
  useEffect(() => {
    if (!map || !selectedStore) return;
    map.panTo(new kakao.maps.LatLng(selectedStore.lat, selectedStore.lng));
  }, [map, selectedStore]);

  // 화면 크기가 바뀌면 카카오 지도도 다시 그려야 빈 영역이 생기지 않는다
  useEffect(() => {
    const container = containerRef.current;
    if (!map || !container) return;
    const observer = new ResizeObserver(() => map.relayout());
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  if (error) {
    return <MapMessage>{MAP_ERROR_MESSAGE}</MapMessage>;
  }
  if (loading) {
    return <MapMessage>지도를 불러오는 중이에요…</MapMessage>;
  }

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="매장 지도. 목록에서도 같은 정보를 볼 수 있어요."
      className="h-full w-full"
    >
      <Map
        center={{ lat: CAMPUS.lat, lng: CAMPUS.lng }}
        level={INITIAL_LEVEL}
        onCreate={setMap}
        className="h-full w-full"
      >
        <CustomOverlayMap
          position={{ lat: CAMPUS.lat, lng: CAMPUS.lng }}
          yAnchor={1.2}
          zIndex={1}
        >
          <span className="rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-bold text-white shadow">
            학원
          </span>
        </CustomOverlayMap>

        {stores.map((store) => {
          const isSelected = store.id === selectedStore?.id;
          return (
            <CustomOverlayMap
              key={store.id}
              position={{ lat: store.lat, lng: store.lng }}
              clickable
              zIndex={isSelected ? 3 : 2}
            >
              {/* 지도 안 버튼은 키보드 순서에서 빼고, 같은 기능은 목록에서 제공한다 */}
              {/* 카카오 오버레이는 처음 그릴 때의 버튼 크기로 가운데를 좌표에 맞춘다.
                  그래서 버튼 크기는 늘 같게 두고(size-6), 가게명은 absolute로 띄우고, 점만 안에서 커지게 해야 점이 좌표에서 벗어나지 않는다. */}
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                onClick={() => onSelect(store.id)}
                className="relative flex size-6 cursor-pointer items-center justify-center"
              >
                {isSelected && (
                  <span className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 rounded-md bg-white px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-zinc-900 shadow">
                    {store.name}
                  </span>
                )}
                <span
                  className={`block rounded-full border-2 border-white shadow ${
                    isSelected
                      ? 'bg-accent-700 size-5'
                      : 'bg-accent-500 size-3.5'
                  }`}
                />
              </button>
            </CustomOverlayMap>
          );
        })}
      </Map>
    </div>
  );
};

const MapMessage = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-full w-full items-center justify-center bg-zinc-50 px-6 text-center text-sm text-zinc-500">
    {children}
  </div>
);
