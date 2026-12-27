import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import {
  AiIcon,
  AppSquareIcon,
  BellIcon,
  Box,
  CalendarIcon,
  CalendarImportIcon,
  ReportIcon,
  HeartIcon,
  MicIcon,
  PawIcon,
  ShapesIcon,
  FriendsIcon,
  type StyledIcon,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

import { type EntitlementFeature } from '../domains/feature-quota.model';

const FEATURE_ICONS = {
  AI_PARSE: AiIcon,
  VOICE_NOTE: MicIcon,
  CHEER: HeartIcon,
  NUDGE: PawIcon,
  FRIEND: FriendsIcon,
  TODO_CATEGORY: ShapesIcon,
  AI_REPORT: ReportIcon,
  AI_SUGGESTION: CalendarIcon,
  CUSTOM_REMINDER_TIME: BellIcon,
  APP_ICON: AppSquareIcon,
  CALENDAR_IMPORT: CalendarImportIcon,
} as const satisfies Record<EntitlementFeature, StyledIcon>;

const ICON_SIZE = 24;

interface PremiumFeatureIconProps extends Omit<ComponentProps<typeof Box>, 'children'> {
  feature: EntitlementFeature;
}

/** 막힌 기능을 권하는 시트의 그림 */
export function PremiumFeatureIcon({ feature, className, ...props }: PremiumFeatureIconProps) {
  const fontScaledSize = useFontScaledSize();
  const Icon = FEATURE_ICONS[feature];
  const iconSize = fontScaledSize(ICON_SIZE);

  return (
    <Box
      className={cn('size-14 items-center justify-center rounded-3xl bg-accent-soft', className)}
      {...props}
    >
      <Icon
        width={iconSize}
        height={iconSize}
        colorClassName="text-foreground"
        faceColorClassName="text-transparent"
      />
    </Box>
  );
}
