'use client';

import { useEffect, type ReactNode } from 'react';

type StorePanelProps = {
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
};

// PC용 상세 패널. 왼쪽 목록 자리를 덮어서 오른쪽 지도는 계속 보이게 한다.
// 목록은 아래에 그대로 두므로 닫으면 보던 스크롤 위치로 돌아간다.
export const StorePanel = ({
  onClose,
  labelledBy,
  children,
}: StorePanelProps) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <section
      aria-labelledby={labelledBy}
      className="absolute inset-0 z-20 scrollbar-gutter-stable overflow-y-auto overscroll-contain bg-white transition-[opacity,translate] duration-200 ease-out starting:-translate-x-3 starting:opacity-0"
    >
      {children}
    </section>
  );
};
