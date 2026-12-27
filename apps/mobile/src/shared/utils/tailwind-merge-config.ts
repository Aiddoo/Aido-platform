import { extendTailwindMerge } from 'tailwind-merge';

/** global.css의 글자 크기·모서리 이름. 알려 주지 않으면 `text-b3`이 색으로 읽히고 `rounded-field`가 다른 모서리와 함께 남는다 */
export const mergeClasses = extendTailwindMerge({
  extend: {
    theme: {
      text: ['display', 'h1', 't2', 't3', 'b1', 'b2', 'b3', 'b4', 'e1', 'e2'],
      radius: ['field'],
    },
  },
});
