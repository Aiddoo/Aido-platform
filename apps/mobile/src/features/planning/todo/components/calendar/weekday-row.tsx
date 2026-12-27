import type { DayOfWeek } from '@aido/api/vocabulary';
import { getDayOfWeekLabel } from '@src/shared/date/format/date-labels';
import { CALENDAR_DAYS_OF_WEEK } from '@src/shared/date/week-start';
import { useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text, type TextColor } from '@src/shared/ui';
import { match } from 'ts-pattern';

function getWeekdayColor(day: DayOfWeek): TextColor {
  return match<DayOfWeek, TextColor>(day)
    .with('SUN', () => 'danger')
    .with('SAT', () => 'info')
    .otherwise(() => 'muted');
}

export function WeekdayRow() {
  const { i18n } = useTranslation();

  return (
    <HStack className="px-2">
      {CALENDAR_DAYS_OF_WEEK.map((day) => (
        <Box key={day} className="h-6.5 flex-1 items-center">
          <Text size="b4" weight="semibold" color={getWeekdayColor(day)}>
            {getDayOfWeekLabel(day, i18n.language)}
          </Text>
        </Box>
      ))}
    </HStack>
  );
}
