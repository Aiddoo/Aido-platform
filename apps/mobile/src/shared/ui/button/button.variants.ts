import { tv } from '@src/shared/utils/tv';

// React Native는 폭을 정하지 않은 가로 상자에 늘어나는 자식(`grow`)이 있으면 남은 폭을 다 차지해 옆 내용을 밀어낸다.
// 세로로 쌓으면 자식이 저절로 버튼 폭에 맞고 버튼은 글자만큼만 넓다
export const buttonVariants = tv({
  base: 'flex-col items-stretch justify-center',
  variants: {
    // heroui의 secondary는 회색 면이라 연한 주황으로 바꾼다
    variant: {
      primary: 'bg-accent',
      secondary: 'bg-accent-soft',
      tertiary: 'bg-default',
      danger: 'bg-danger',
    },
    size: {
      sm: 'h-auto min-h-9 rounded-full px-3.5 py-1',
      md: 'h-auto min-h-11 rounded-field px-3.5 py-1.5',
      lg: 'h-auto min-h-13.5 rounded-field px-4 py-2',
    },
    // heroui는 버튼 전체를 0.5로 흐려 면이 흰 바탕과 1.12:1이 된다. 면은 또렷하게 두고 글자만 흐린다
    hasDisabledFace: { true: 'bg-track disabled:opacity-100' },
    isLoading: { true: 'disabled:opacity-100' },
  },
});

// heroui가 `text-b3`을 색으로 읽어 글자색 클래스와 함께 주면 하나가 사라진다. 색은 heroui 변형이 정하게 둔다
export const buttonLabelVariants = tv({
  base: 'shrink text-center',
  variants: {
    size: {
      sm: 'font-bold text-b3',
      md: 'font-semibold text-b3',
      lg: 'font-bold',
    },
    // `track` 면 위에서 라이트 5.43:1, 다크 6.08:1이다. heroui 기본 0.5는 라이트가 3.03:1이라 모자란다
    isDisabled: { true: 'opacity-70' },
  },
});

/** 간격은 heroui가 버튼에 주는 값과 같다. 기다리는 동안은 폭을 지키려고 지우지 않고 숨긴다 */
export const buttonContentVariants = tv({
  base: 'shrink',
  variants: {
    // 글자 폭에 딱 맞춘 칸은 Android 큰 글꼴에서 마지막 글자가 잘린다. 글자만 있으면 세로 상자로 두어 버튼 폭을 다 준다
    isTextOnly: { true: 'flex-col', false: 'flex-row items-center justify-center' },
    size: { sm: 'gap-1.5', md: 'gap-2', lg: 'gap-2.5' },
    isLoading: { true: 'opacity-0' },
  },
});
