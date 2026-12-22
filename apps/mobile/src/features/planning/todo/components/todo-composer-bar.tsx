import { HStack, ScrollFade } from '@src/shared/ui';
import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

interface TodoComposerBarProps {
  /** 정한 값의 칩. 넘치면 이 칸만 옆으로 민다 */
  chips: ReactNode;
  /** 칩에 없는 값을 고르는 "더 보기" */
  more: ReactNode;
  /** 줄 끝의 저장·말하기 버튼. 저장 버튼이 따로 있는 창은 비운다 */
  children?: ReactNode;
}

/** 할 일을 쓰고 고치는 창의 맨 아래 한 줄. 칩이 넘쳐도 "더 보기"와 저장은 늘 제자리에 보인다 */
export function TodoComposerBar({ chips, more, children }: TodoComposerBarProps) {
  return (
    <HStack gap={8} align="center">
      <ScrollFade surface="sheet" className="flex-1">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          contentContainerClassName="items-center gap-1.5"
        >
          {chips}
        </ScrollView>
      </ScrollFade>
      {more}
      {children}
    </HStack>
  );
}
