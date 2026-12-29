import { cn } from '@src/shared/utils/cn';
import { type ReactNode, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

import { HStack } from '../h-stack/h-stack';
import { Text } from '../text/text';

interface FieldMessageProps {
  message?: string | undefined;
  /** 줄 오른쪽(글자 수 등) */
  counter?: ReactNode;
}

/** 칸 아래의 오류 문장. 문장이 없어도 한 줄을 비워 두어 오류가 나와도 아래가 밀리지 않는다 */
export function FieldMessage({ message, counter }: FieldMessageProps) {
  // live region은 iOS가 읽지 않고, Android도 문장과 함께 새로 그린 줄은 읽지 않는다
  useEffect(() => {
    if (message != null) {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    }
  }, [message]);

  return (
    <HStack gap={8}>
      <Text
        size="b4"
        weight="semibold"
        color="danger"
        className={cn('flex-1', message == null && 'opacity-0')}
      >
        {message ?? ' '}
      </Text>
      {counter}
    </HStack>
  );
}
