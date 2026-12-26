import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  BottomSheet,
  Button,
  Image,
  Meter,
  RouteBottomSheet,
  type SheetRouteExit,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import { type ComponentProps, useEffect } from 'react';

import { type CatBadge, CatBadgePolicy } from '../domains/cat-badge.model';
import { useCatBadgeId } from '../hooks/use-achievement-params';
import { useGetCatBadgesQueryOptions } from '../queries/achievement.queries';
import {
  getCatBadgeGoalKey,
  getCatBadgeImage,
  getCatBadgeNameKey,
  getCatBadgeRemainingKey,
} from '../utils/cat-badge.view-model';
import { EarnedBadgeImage } from './earned-badge-image';

const IMAGE_SIZE_PT = 184;

type CatBadgeBottomSheetProps = Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
>;

export function CatBadgeBottomSheet(props: CatBadgeBottomSheetProps) {
  return (
    <RouteBottomSheet
      {...props}
      fallbackHref="/achievements"
      loading={<CatBadgeBottomSheet.Loading />}
    >
      {(sheet) => <CatBadgeBottomSheet.Cat onClose={sheet.close} />}
    </RouteBottomSheet>
  );
}

function CatBadgeBottomSheetCat({ onClose }: { onClose: (next?: SheetRouteExit) => void }) {
  const { t } = useTranslation(['achievement', 'appIcon']);
  const [catBadgeId] = useCatBadgeId();
  const { data: badges } = useSuspenseQuery(useGetCatBadgesQueryOptions());
  const badge = badges.find(({ id }) => id === catBadgeId);

  // 서버가 이 고양이를 내려 주지 않으면 보일 것이 없다
  useEffect(() => {
    if (badge == null) {
      onClose();
    }
  }, [badge, onClose]);

  if (badge == null) {
    return null;
  }

  return (
    <VStack align="center" gap={8} className="pb-4">
      {CatBadgePolicy.isAchieved(badge) ? (
        <EarnedBadgeImage source={getCatBadgeImage(badge)} size={IMAGE_SIZE_PT} />
      ) : (
        <Image
          source={getCatBadgeImage(badge)}
          style={{ width: IMAGE_SIZE_PT, height: IMAGE_SIZE_PT }}
        />
      )}
      <BottomSheet.Title>{t(getCatBadgeNameKey(badge))}</BottomSheet.Title>
      <BottomSheet.Description>
        {t(getCatBadgeGoalKey(badge), { count: badge.targetCount })}
      </BottomSheet.Description>
      {CatBadgePolicy.isAchieved(badge) ? (
        <MetDate achievedAt={badge.achievedAt} />
      ) : (
        <CatBadgeBottomSheet.Remaining
          badge={badge}
          onStart={() => onClose({ type: 'dismiss-to', href: '/feed' })}
        />
      )}
    </VStack>
  );
}
CatBadgeBottomSheet.Cat = CatBadgeBottomSheetCat;

interface CatBadgeBottomSheetRemainingProps {
  badge: CatBadge;
  onStart: () => void;
}

/** 만나기까지 남은 수와 할 일로 가는 버튼 */
function CatBadgeBottomSheetRemaining({ badge, onStart }: CatBadgeBottomSheetRemainingProps) {
  const { t } = useTranslation(['achievement', 'appIcon']);

  return (
    <VStack gap={20} className="w-full pt-3">
      <VStack gap={8}>
        <Meter value={badge.currentCount} maximum={badge.targetCount} size="md" />
        <Text size="b3" weight="semibold" align="center">
          {t(getCatBadgeRemainingKey(badge), { count: CatBadgePolicy.getRemainingCount(badge) })}
        </Text>
      </VStack>
      <Button onPress={onStart}>{t('achievement:catBadges.startNow')}</Button>
    </VStack>
  );
}
CatBadgeBottomSheet.Remaining = CatBadgeBottomSheetRemaining;

function CatBadgeBottomSheetLoading() {
  return (
    <VStack align="center" gap={8} className="pb-4" accessibilityState={{ busy: true }}>
      <Skeleton className="rounded-full" style={{ width: IMAGE_SIZE_PT, height: IMAGE_SIZE_PT }} />
      <TextSkeleton size="t3" className="w-28" />
      <TextSkeleton size="b3" className="w-40" />
    </VStack>
  );
}
CatBadgeBottomSheet.Loading = CatBadgeBottomSheetLoading;

function MetDate({ achievedAt }: { achievedAt: NonNullable<CatBadge['achievedAt']> }) {
  const { t } = useTranslation('achievement');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  return (
    <Text size="b3" color="muted" align="center">
      {t('catBadges.metOn', {
        date: formatYearAwareDateLabel(achievedAt, todayKey, dateFormatContext),
      })}
    </Text>
  );
}
