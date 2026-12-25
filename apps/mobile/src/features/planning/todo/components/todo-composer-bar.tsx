import { HStack, ScrollFade } from '@src/shared/ui';
import type { ReactNode, Ref } from 'react';
import { ScrollView, type ScrollViewInstance } from 'react-native';

interface TodoComposerBarProps {
  /** 정한 값의 칩. 넘치면 이 칸만 옆으로 민다 */
  chips: ReactNode;
  /** 칩에 없는 값을 고르는 "더 보기" */
  more: ReactNode;
  /** 고쳐야 할 칩을 보이는 자리로 밀 때 쓴다 */
  scrollRef?: Ref<ScrollViewInstance>;
}

/** 할 일을 쓰고 고치는 창의 칩 줄. 칩이 넘쳐도 "더 보기"는 늘 제자리에 보인다 */
export function TodoComposerBar({ chips, more, scrollRef }: TodoComposerBarProps) {
  return (
    <HStack gap={8} align="center" className="min-h-11">
      <ScrollFade surface="sheet" className="flex-1">
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          contentContainerClassName="items-center gap-1.5"
        >
          {chips}
        </ScrollView>
      </ScrollFade>
      {more}
    </HStack>
  );
}
