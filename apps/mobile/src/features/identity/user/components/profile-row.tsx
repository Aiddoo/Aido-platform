import { useTranslation } from '@src/shared/i18n';
import { Box, ListRow, H4, HStack, SettingsListGroup, TextSkeleton } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import {
  useIsMyPageMenuItemSelected,
  useMyPageMenuNavigate,
} from '../hooks/use-my-page-menu-navigation';
import { useGetMeQueryOptions } from '../queries/user.queries';
import { UserAvatar } from './user-avatar';

interface ProfileRowProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'onPress'
> {
  /** 구독 기능을 모르도록 route가 조립해 넘긴다. 같은 경계 안이라 함께 로딩하고 함께 실패한다 */
  tierChip: ReactNode;
}

/** 마이 맨 위의 프로필 한 줄. 긴 이름은 끝을 줄이고, 끝까지는 프로필 화면이 보인다 */
export function ProfileRow({ tierChip, className, ...props }: ProfileRowProps) {
  const { t } = useTranslation('user');
  const navigate = useMyPageMenuNavigate();
  const isSelected = useIsMyPageMenuItemSelected('/settings/profile');
  const { data: user } = useSuspenseQuery(useGetMeQueryOptions());

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={() => navigate('/settings/profile')}
      className={cn('rounded-3xl px-4 py-3', isSelected && 'bg-default', className)}
      {...props}
    >
      <HStack gap={12} align="center">
        <UserAvatar
          size="lg"
          alt={t('profile.avatarAlt', { name: user.name })}
          profileImage={user.profileImage}
        />
        <HStack flex={1} align="center" gap={6}>
          <H4 numberOfLines={1} className="shrink">
            {user.name}
          </H4>
          {tierChip}
        </HStack>
        <ListRow.Arrow />
      </HStack>
      <PressableFeedback.Highlight className="rounded-3xl" />
    </PressableFeedback>
  );
}

function ProfileRowLoading() {
  return (
    <HStack gap={12} align="center" className="rounded-3xl px-4 py-3">
      <Skeleton className="size-12 rounded-full" />
      <Box className="flex-1">
        <TextSkeleton size="t3" className="w-24" />
      </Box>
      <ListRow.Arrow isLoading />
    </HStack>
  );
}
ProfileRow.Loading = ProfileRowLoading;

ProfileRow.Error = SettingsListGroup.Error;
