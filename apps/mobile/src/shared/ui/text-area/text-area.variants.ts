import { tv } from '@src/shared/utils/tv';

/** `filled`의 상자 모양은 `Input`과 함께 쓰는 `fieldBoxVariants`다 */
export const textAreaContainerVariants = tv({
  variants: {
    variant: {
      filled: 'min-h-30 py-3',
      plain: 'min-h-14 py-1',
      bare: 'flex-1',
      title: '',
      row: '',
    },
    isDisabled: { true: 'opacity-disabled' },
  },
});

export const textAreaTextVariants = tv({
  base: 'flex-1 font-medium text-foreground',
  variants: {
    variant: {
      filled: 'text-(length:--text-b2)',
      plain: 'text-b3',
      // 키보드에 바로 붙는 칸이다. 줄을 바꾼 새 줄이 칸 밖으로 나가 커서가 잠깐 잘리지 않게 한 줄 넘게 비워 둔다
      bare: 'pb-10 text-(length:--text-b2)',
      // 높이를 정하지 않으면 네이티브가 내용만큼 늘린다. RN이 여러 줄 칸에 넣는 위 여백 5도 없애 옆 체크 상자와 줄을 맞춘다
      title: 'flex-none pt-0 text-t3',
      row: 'flex-none pt-0 text-b3',
    },
  },
});
