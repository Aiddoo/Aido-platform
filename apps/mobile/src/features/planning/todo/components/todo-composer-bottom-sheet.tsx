import { KeyboardBottomSheet, VStack } from '@src/shared/ui';
import type { ComponentProps } from 'react';

interface TodoComposerBottomSheetProps extends ComponentProps<typeof KeyboardBottomSheet> {
  testID?: string;
}

/**
 * 할 일을 쓰고 고치는 입력 시트. 제목 칸을 내용에, 칩·저장 버튼 줄을 `footer`에 둔다.
 * 말하기 단계와 시트를 나눠 쓰는 새 할 일 창(`TodoCreateForm`)은 같은 간격을 스스로 둔다
 */
export function TodoComposerBottomSheet({
  testID,
  children,
  ...props
}: TodoComposerBottomSheetProps) {
  return (
    <KeyboardBottomSheet {...props}>
      {/* 시트 본문과 footer 여백이 겹쳐 버튼 줄이 제목에서 멀어지지 않게 당긴다 */}
      <VStack className="-mb-3 pt-4" testID={testID}>
        {children}
      </VStack>
    </KeyboardBottomSheet>
  );
}
