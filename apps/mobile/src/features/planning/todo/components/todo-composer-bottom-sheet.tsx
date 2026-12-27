import { Box, HStack, KeyboardBottomSheet, VStack } from '@src/shared/ui';
import type { ComponentProps, ReactNode } from 'react';

interface TodoComposerBottomSheetProps extends Omit<
  ComponentProps<typeof KeyboardBottomSheet>,
  'children' | 'footer'
> {
  /** 제목 칸. 그 둘레에 뜨는 안내도 함께 넣는다 */
  title: ReactNode;
  /** 고른 날짜·시간·반복 */
  chips?: ReactNode;
  subTodos?: ReactNode;
  /** 저장 버튼. 곁에 둘 버튼도 함께 넣는다 */
  save: ReactNode;
  /** 칸 대신 보일 장면(말하기). 보이는 동안 칸과 버튼 줄을 그리지 않는다 */
  scene?: ReactNode;
  onTouchStart?: ComponentProps<typeof Box>['onTouchStart'];
  testID?: string;
}

/**
 * 할 일을 쓰고 고치는 시트. 쓰는 순서대로 받아 자리를 정한다.
 * 칩과 저장은 키보드 바로 위의 한 줄이라 하위 할 일이 길어져도 늘 보인다
 */
export function TodoComposerBottomSheet({
  title,
  chips,
  subTodos,
  save,
  scene = null,
  onTouchStart,
  testID,
  ...props
}: TodoComposerBottomSheetProps) {
  return (
    <KeyboardBottomSheet
      {...props}
      footer={
        scene == null && (
          <HStack
            gap={8}
            align="end"
            justify={chips == null ? 'end' : 'start'}
            onTouchStart={onTouchStart}
          >
            {chips != null && <Box className="flex-1">{chips}</Box>}
            {save}
          </HStack>
        )
      }
    >
      {scene ?? (
        // 시트 본문과 footer 여백이 겹쳐 버튼 줄이 제목에서 멀어지지 않게 당긴다
        <VStack gap={8} className="-mb-3 pt-4" testID={testID} onTouchStart={onTouchStart}>
          {title}
          {subTodos}
        </VStack>
      )}
    </KeyboardBottomSheet>
  );
}
