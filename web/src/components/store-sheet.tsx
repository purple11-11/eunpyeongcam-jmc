'use client';

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';

type StoreSheetProps = {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  // 접힌 시트의 윗변을 이 요소(모바일 지도)의 아랫변에 맞춘다 → 목록 영역만 덮는다
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
};

const SHEET_SIZE = {
  COLLAPSED: 'collapsed',
  EXPANDED: 'expanded',
} as const;
type SheetSize = (typeof SHEET_SIZE)[keyof typeof SHEET_SIZE];

// 펼쳤을 때 화면 위쪽에 남기는 여백(px)
const EXPANDED_TOP_GAP = 24;
// 접힌 높이보다 이만큼(px) 더 내려 끌면 닫는다
const CLOSE_DRAG_DISTANCE = 80;
// 이보다 적게 움직이면 끌기가 아니라 누르기로 본다
const DRAG_THRESHOLD = 6;
// 아래 클래스의 duration-250과 같아야 한다
const ANIMATION_MS = 250;

type Heights = { collapsed: number; expanded: number };

// 모바일용 바텀 시트. 지도는 계속 만질 수 있게 모달로 띄우지 않는다.
// 손잡이만 끌 수 있어서 시트 안의 스크롤과 끌기가 섞이지 않는다.
export const StoreSheet = ({
  open,
  onClose,
  labelledBy,
  anchorRef,
  children,
}: StoreSheetProps) => {
  // 닫힐 때 내려가는 애니메이션이 끝날 때까지 그려 둔다
  const [isRendered, setIsRendered] = useState(open);
  const [isShown, setIsShown] = useState(false);
  const [size, setSize] = useState<SheetSize>(SHEET_SIZE.COLLAPSED);
  const [heights, setHeights] = useState<Heights | null>(null);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const wasDraggedRef = useRef(false);

  // open이 바뀌는 순간에 맞춰 상태를 바꾼다 (렌더 중 이전 값과 비교하는 React 권장 방식)
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setIsRendered(true);
      setSize(SHEET_SIZE.COLLAPSED);
    } else {
      setIsShown(false);
    }
  }

  // 화면 크기가 바뀌면 접힌·펼친 높이를 다시 잰다
  useEffect(() => {
    if (!isRendered) return;
    const measure = () => {
      const anchorBottom =
        anchorRef.current?.getBoundingClientRect().bottom ?? 0;
      setHeights({
        collapsed: window.innerHeight - anchorBottom,
        expanded: window.innerHeight - EXPANDED_TOP_GAP,
      });
    };
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    };
  }, [isRendered, anchorRef]);

  // 높이를 잰 다음 프레임에 올려서, 아래에서 올라오는 애니메이션이 보이게 한다
  useEffect(() => {
    if (!open || !heights || isShown) return;
    const frame = requestAnimationFrame(() => setIsShown(true));
    return () => cancelAnimationFrame(frame);
  }, [open, heights, isShown]);

  useEffect(() => {
    if (open || !isRendered) return;
    const timer = setTimeout(() => {
      setIsRendered(false);
      setHeights(null);
    }, ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [open, isRendered]);

  // 모달이 아니라 Esc를 직접 처리한다
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!isRendered) return null;

  const restingHeight =
    heights === null
      ? 0
      : size === SHEET_SIZE.EXPANDED
        ? heights.expanded
        : heights.collapsed;
  const height = dragHeight ?? restingHeight;
  const isExpanded = size === SHEET_SIZE.EXPANDED;

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startY: event.clientY, startHeight: restingHeight };
    wasDraggedRef.current = false;
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || !heights) return;
    const distance = drag.startY - event.clientY;
    if (!wasDraggedRef.current && Math.abs(distance) < DRAG_THRESHOLD) return;
    wasDraggedRef.current = true;
    setDragHeight(
      Math.min(heights.expanded, Math.max(0, drag.startHeight + distance)),
    );
  };

  // 손을 떼면 접힌 높이와 펼친 높이 중 가까운 쪽에 붙이고, 많이 내렸으면 닫는다
  const handlePointerUp = () => {
    dragRef.current = null;
    if (!wasDraggedRef.current || dragHeight === null || !heights) return;
    if (dragHeight < heights.collapsed - CLOSE_DRAG_DISTANCE) {
      onClose();
    } else {
      const middle = (heights.collapsed + heights.expanded) / 2;
      setSize(dragHeight > middle ? SHEET_SIZE.EXPANDED : SHEET_SIZE.COLLAPSED);
    }
    setDragHeight(null);
  };

  // 시트 안의 글자 칸에 들어가면 펼친다. 접힌 시트는 키보드가 올라오면 보이는 곳이 거의 없다
  const handleFocus = (event: FocusEvent<HTMLElement>) => {
    const { target } = event;
    if (
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && target.type !== 'file')
    ) {
      setSize(SHEET_SIZE.EXPANDED);
    }
  };

  // 끌지 않고 누르기만 하면(키보드 포함) 접기·펼치기를 바꾼다
  const handleHandleClick = () => {
    if (wasDraggedRef.current) {
      wasDraggedRef.current = false;
      return;
    }
    setSize(isExpanded ? SHEET_SIZE.COLLAPSED : SHEET_SIZE.EXPANDED);
  };

  return (
    <section
      role="dialog"
      aria-labelledby={labelledBy}
      onFocus={handleFocus}
      style={{ height }}
      className={`fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.12)] motion-safe:duration-250 motion-safe:ease-out ${
        dragHeight === null ? 'motion-safe:transition-[translate,height]' : ''
      } ${isShown ? 'translate-y-0' : 'translate-y-full'}`}
    >
      <button
        type="button"
        onClick={handleHandleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label={isExpanded ? '시트 접기' : '시트 펼치기'}
        className="flex h-6 w-full shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
      >
        <span
          aria-hidden="true"
          className="h-1 w-10 rounded-full bg-zinc-300"
        />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {children}
      </div>
    </section>
  );
};
