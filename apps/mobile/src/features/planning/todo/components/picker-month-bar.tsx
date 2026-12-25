import { addMonthsToDateKey, type DateKey } from '@src/shared/date/date-key';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { ArrowLeftIcon, ArrowRightIcon, HStack, IconButton, Text } from '@src/shared/ui';
import type { ComponentProps } from 'react';

interface PickerMonthBarProps extends Omit<ComponentProps<typeof HStack>, 'children'> {
  /** 보이는 달의 1일 */
  value: DateKey;
  onChange: (monthKey: DateKey) => void;
}

/** 보이는 달의 이름과 이전·다음 달 버튼 */
export function PickerMonthBar({ value, onChange, ...props }: PickerMonthBarProps) {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();

  return (
    <HStack align="center" {...props}>
      <Text size="b2" weight="bold" className="flex-1 px-2">
        {formatDateKeyLabel(value, 'yearMonth', dateFormatContext)}
      </Text>
      <IconButton
        accessibilityLabel={t('calendar.previousMonth')}
        icon={
          <ArrowLeftIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName="text-muted"
          />
        }
        onPress={() => onChange(addMonthsToDateKey(value, -1))}
      />
      <IconButton
        accessibilityLabel={t('calendar.nextMonth')}
        icon={
          <ArrowRightIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName="text-muted"
          />
        }
        onPress={() => onChange(addMonthsToDateKey(value, 1))}
      />
    </HStack>
  );
}
