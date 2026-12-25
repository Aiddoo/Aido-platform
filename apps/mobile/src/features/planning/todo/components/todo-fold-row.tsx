import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { ArrowRightIcon, Box, HStack, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';
import type { ReactNode } from 'react';

import {
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
  TODO_STAMP_SIZE_PT,
} from '../utils/todo-row.geometry';

const CHEVRON_SIZE = 18;

interface TodoFoldRowProps {
  label: string;
  /** 도장 자리에 놓는 그림. 넘기지 않으면 펼칠 방향의 화살표다 */
  leading?: ReactNode;
  /** 접고 펴는 줄이면 펼쳐 있는지. 누를 때마다 더 보이기만 하는 줄은 넘기지 않는다 */
  isExpanded?: boolean;
  onPress: () => void;
  testID?: string;
}

/** 접힌 할 일을 여는 줄. 할 일 줄과 같은 높이이고 글자가 제목과 한 줄에 선다 */
export function TodoFoldRow({ label, leading, isExpanded, onPress, testID }: TodoFoldRowProps) {
  const fontScaledSize = useFontScaledSize();
  const chevronSize = fontScaledSize(CHEVRON_SIZE);

  return (
    <PressableFeedback
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: isExpanded }}
      testID={testID}
    >
      <HStack
        gap={TODO_STAMP_GAP_PT}
        align="center"
        style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
      >
        {leading ?? (
          <Box
            className={cn('items-center', isExpanded === true ? '-rotate-90' : 'rotate-90')}
            style={{ width: TODO_STAMP_SIZE_PT.md }}
          >
            <ArrowRightIcon width={chevronSize} height={chevronSize} colorClassName="text-muted" />
          </Box>
        )}
        <Text size="b3" weight="semibold" color="muted" className="shrink tabular-nums">
          {label}
        </Text>
      </HStack>
    </PressableFeedback>
  );
}
