import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useOpenAppSettings } from '@src/shared/hooks/use-open-app-settings';
import { useTranslation } from '@src/shared/i18n';
import {
  CalendarIcon,
  CopyIcon,
  HStack,
  LockIcon,
  Mascot,
  QueryErrorFallback,
  Spacing,
  type StyledIcon,
  Text,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import type { CalendarPermissionView } from '../utils/todo-import.view-model';

interface CalendarPermissionPromptProps {
  view: CalendarPermissionView;
}

const FACT_ICON_SIZE = 24;

/** 시스템 캘린더 창 바로 앞의 안내다(App Store 5.1.1, Play 눈에 띄는 공개) */
export function CalendarPermissionPrompt({ view }: CalendarPermissionPromptProps) {
  const { t } = useTranslation('todoImport');
  const appSettings = useOpenAppSettings();

  return (
    <VStack align="center">
      <Mascot pose="seated" className="h-28" />
      <Spacing size={16} />
      <Surface className="w-full gap-4 p-5">
        {match(view)
          .with('ask', () => (
            <>
              <Fact Icon={CalendarIcon}>{t('permission.facts.sources')}</Fact>
              <Fact Icon={LockIcon}>{t('permission.facts.saved')}</Fact>
              <Fact Icon={CopyIcon}>{t('permission.facts.oneTime')}</Fact>
            </>
          ))
          .with('denied', 'blocked', () => (
            // Mac은 아이두 설정 화면이 아니라 시스템 설정의 개인정보 보호에서 켠다
            <WordWrapText size="b2" align="center">
              {appSettings.canOpen
                ? t('permission.deniedDescription')
                : t('permission.deniedDescriptionMac')}
            </WordWrapText>
          ))
          .exhaustive()}
      </Surface>
    </VStack>
  );
}
CalendarPermissionPrompt.Error = QueryErrorFallback;

interface FactProps {
  Icon: StyledIcon;
  children: string;
}

function Fact({ Icon, children }: FactProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(FACT_ICON_SIZE);

  return (
    <HStack align="center" gap={12}>
      <Icon width={iconSize} height={iconSize} colorClassName="text-accent-soft-foreground" />
      <Text size="b2" weight="semibold" className="flex-1">
        {children}
      </Text>
    </HStack>
  );
}
