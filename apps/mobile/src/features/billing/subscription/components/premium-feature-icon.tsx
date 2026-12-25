import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import {
  AiFilledIcon,
  AppSquareIcon,
  BellFilledIcon,
  Box,
  CalendarIcon,
  CalendarImportIcon,
  DocsIcon,
  HeartFilledIcon,
  CategoryIcon,
  MicIcon,
  PawIcon,
  PersonFilledIcon,
  type StyledIcon,
} from '@src/shared/ui';

import { type EntitlementFeature } from '../domains/feature-quota.model';

const FEATURE_ICONS = {
  AI_PARSE: AiFilledIcon,
  VOICE_NOTE: MicIcon,
  CHEER: HeartFilledIcon,
  NUDGE: PawIcon,
  FRIEND: PersonFilledIcon,
  TODO_CATEGORY: CategoryIcon,
  AI_REPORT: DocsIcon,
  AI_SUGGESTION: CalendarIcon,
  CUSTOM_REMINDER_TIME: BellFilledIcon,
  APP_ICON: AppSquareIcon,
  CALENDAR_IMPORT: CalendarImportIcon,
} as const satisfies Record<EntitlementFeature, StyledIcon>;

const ICON_SIZE = 24;

/** 막힌 기능을 권하는 시트의 그림 */
export function PremiumFeatureIcon({ feature }: { feature: EntitlementFeature }) {
  const fontScaledSize = useFontScaledSize();
  const Icon = FEATURE_ICONS[feature];
  const iconSize = fontScaledSize(ICON_SIZE);

  return (
    <Box className="size-14 items-center justify-center rounded-3xl bg-accent-soft">
      <Icon width={iconSize} height={iconSize} colorClassName="text-accent-soft-foreground" />
    </Box>
  );
}
