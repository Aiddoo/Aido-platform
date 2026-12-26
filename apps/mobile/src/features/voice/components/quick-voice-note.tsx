import { BottomSheet, Box, VStack } from '@src/shared/ui';
import type { ReactNode } from 'react';

import { HeardText } from './heard-text';

interface QuickVoiceNoteProps {
  title: string;
  /** 들은 말. 줄이지 않고 다 보이고, 길면 시트가 스크롤한다 */
  heardText?: string;
  /** 제목 아래 안내. `BottomSheet.Description`을 한 줄에 하나씩 둔다 */
  children?: ReactNode;
}

/** 말하기가 사람의 답을 기다리는 쪽지의 내용. 버튼은 시트의 `footer`에 둔다 */
export function QuickVoiceNote({ title, heardText, children }: QuickVoiceNoteProps) {
  return (
    <VStack gap={20} testID="quick-voice-note">
      <VStack gap={12}>
        <BottomSheet.Decoration />
        <VStack gap={6}>
          <BottomSheet.Title>{title}</BottomSheet.Title>
          {children}
        </VStack>
      </VStack>
      {heardText != null && (
        <Box className="rounded-3xl bg-surface-secondary px-4 py-3">
          <HeardText size="b2">{heardText}</HeardText>
        </Box>
      )}
    </VStack>
  );
}
