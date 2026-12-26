import { useTrack } from '@src/shared/analytics';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useRouter } from 'expo-router';
import { Chip, PressableFeedback } from 'heroui-native';
import type { ComponentProps } from 'react';

import { WhatsNewPolicy } from '../domains/whats-new.model';
import { useUnseenCampaignReleaseId } from '../hooks/use-unseen-campaign-release-id';
import type { ReleaseEntry } from '../schemas/release-entry.schema';

interface ReleaseRowProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'onPress' | 'isDisabled'
> {
  release: ReleaseEntry;
}

/** 기능이 주인공이고 버전·날짜는 조용히 아래에 둔다 */
export function ReleaseRow({ release, className, ...props }: ReleaseRowProps) {
  const { t } = useTranslation('whatsNew');
  const { trackEvent } = useTrack();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  // 새 기능 표시는 서버 캠페인이 가리키는 출시를 아직 보지 않았을 때만이다
  const isNew = useUnseenCampaignReleaseId() === release.id;
  const tourId = WhatsNewPolicy.findTourId(release);
  const { cta } = release;
  const isPressable = tourId != null || cta != null;
  const title = t(release.titleKey);
  const updatedOn = {
    version: release.version,
    date: formatYearAwareDateKeyLabel(release.releasedOn, todayKey, dateFormatContext),
  };
  const label = `${title}, ${t('list.updatedOnLabel', updatedOn)}`;

  const handlePress = () => {
    if (tourId != null) {
      push({ pathname: '/whats-new', params: { releaseId: tourId, source: 'mypage' } });
      return;
    }
    if (cta != null) {
      trackEvent('whats_new_cta_pressed', { release_id: release.id, step: 'list' });
      push(cta.href);
    }
  };

  return (
    <PressableFeedback
      accessibilityRole={isPressable ? 'button' : 'text'}
      accessibilityLabel={isNew ? `${label}, ${t('list.unseenLabel')}` : label}
      testID={`whats-new-release-${release.id}`}
      className={cn('rounded-3xl bg-surface p-4', className)}
      isDisabled={!isPressable}
      onPress={handlePress}
      {...props}
    >
      <VStack gap={8}>
        {/* Chip도 Pressable이라 그대로 두면 칩 자리 탭을 가로채 줄이 눌리지 않는다 */}
        {isNew && (
          <Chip size="sm" variant="soft" pointerEvents="none">
            <Chip.Label>{t('list.newBadge')}</Chip.Label>
          </Chip>
        )}
        <VStack gap={4}>
          <Text size="b2" weight="semibold">
            {title}
          </Text>
          <Text size="b4" color="muted">
            {t(release.descriptionKey)}
          </Text>
        </VStack>
        <Text size="e1" color="muted">
          {t('list.updatedOn', updatedOn)}
        </Text>
      </VStack>
    </PressableFeedback>
  );
}
