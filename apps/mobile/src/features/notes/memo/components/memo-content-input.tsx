import { MEMO_LIMITS } from '@aido/api/vocabulary';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTranslation } from '@src/shared/i18n';
import { Text, TextArea } from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { type ComponentProps, useEffect, useEffectEvent, useImperativeHandle, useRef } from 'react';
import { AccessibilityInfo, type TextInputInstance } from 'react-native';

import { getMemoLengthNotice } from '../utils/memo-length.view-model';

interface MemoContentInputProps extends Omit<
  ComponentProps<typeof TextArea>,
  'variant' | 'counter' | 'isInvalid' | 'errorMessage' | 'shouldPreserveErrorSpace' | 'value'
> {
  value: string;
}

/** 메모 본문 칸. 한도에 가까우면 글자 수를, 넘으면 저장이 꺼진 까닭을 함께 보인다 */
export function MemoContentInput({ ref, value, ...props }: MemoContentInputProps) {
  const { t } = useTranslation('memo');
  const inputRef = useRef<TextInputInstance>(null);
  const hasLaidOutRef = useRef(false);
  useImperativeHandle<TextInputInstance | null, TextInputInstance | null>(
    ref,
    () => inputRef.current,
    [],
  );
  const { locale } = useDateFormatContext();
  const notice = getMemoLengthNotice(value);
  const max = formatCount(MEMO_LIMITS.MAX_CONTENT_LENGTH, locale);
  const length = notice.type === 'none' ? null : formatCount(notice.length, locale);
  const errorMessage = notice.type === 'over' ? t('length.exceeded', { max }) : undefined;

  // 글자마다 읽으면 쓰기를 방해해 한도에 가까워진 때와 넘은 때만 한 번씩 읽는다
  const announceNotice = useEffectEvent(() => {
    if (length == null) {
      return;
    }
    AccessibilityInfo.announceForAccessibilityWithOptions(
      errorMessage ?? t('length.label', { length, max }),
      { queue: true },
    );
  });
  useEffect(() => {
    announceNotice();
  }, [notice.type]);

  // iOS는 칸 높이가 정해지기 전에 첫 줄로 스크롤해, 긴 메모를 열면 첫 줄이 한 줄 위로 밀려 잘린다
  const scrollToStartOnFirstLayout = () => {
    if (hasLaidOutRef.current) {
      return;
    }
    hasLaidOutRef.current = true;
    if (process.env.EXPO_OS === 'ios' && inputRef.current?.isFocused() === false) {
      inputRef.current.setSelection(0, 0);
    }
  };

  return (
    <TextArea
      ref={inputRef}
      variant="bare"
      onLayout={scrollToStartOnFirstLayout}
      shouldPreserveErrorSpace={false}
      value={value}
      errorMessage={errorMessage}
      counter={
        length == null ? undefined : (
          <Text
            size="e1"
            tone={notice.type === 'over' ? 'danger' : 'neutral'}
            shade={6}
            className="tabular-nums"
            accessibilityLabel={t('length.label', { length, max })}
            testID="memo-length-counter"
          >
            {t('length.counter', { length, max })}
          </Text>
        )
      }
      {...props}
    />
  );
}
