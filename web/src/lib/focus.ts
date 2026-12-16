// 처리하는 동안 입력 칸 선택을 풀어 테두리와 모바일 키보드를 치운다
export const releaseFocus = () => {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
};
