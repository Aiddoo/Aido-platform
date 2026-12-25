import { extendTailwindMerge } from 'tailwind-merge';

/** 글자 크기만 주는 입력 칸 전용 클래스. 색 클래스와 부딪히지 않게 따로 묶는다 */
const TEXT_INPUT_SIZE_CLASSES = [
  'text-input-display',
  'text-input-h1',
  'text-input-t1',
  'text-input-t2',
  'text-input-t3',
  'text-input-b1',
  'text-input-b2',
  'text-input-b3',
  'text-input-b4',
  'text-input-e1',
  'text-input-e2',
] as const;

/** global.css의 글자 크기·모서리 이름. 알려 주지 않으면 `text-b3`이 색으로 읽히고 `rounded-field`가 다른 모서리와 함께 남는다 */
export const mergeClasses = extendTailwindMerge<'text-input'>({
  extend: {
    theme: {
      text: ['display', 'h1', 't1', 't2', 't3', 'b1', 'b2', 'b3', 'b4', 'e1', 'e2'],
      radius: ['field'],
    },
    classGroups: { 'text-input': [...TEXT_INPUT_SIZE_CLASSES] },
  },
});
