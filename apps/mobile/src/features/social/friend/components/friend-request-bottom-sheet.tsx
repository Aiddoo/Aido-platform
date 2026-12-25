import { useTranslation } from '@src/shared/i18n';
import { Box, H4, TextButton, VStack } from '@src/shared/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

import { useGetReceivedRequestsInfiniteQueryOptions } from '../queries/friend.queries';
import { ReceivedRequestList } from './received-request-list';

interface FriendRequestBottomSheetProps {
  /** 마지막 요청까지 답했을 때 */
  onFinish: () => void;
  onSeeAll: () => void;
}

/** 받은 친구 요청에 그 자리에서 답하는 시트 내용 */
export function FriendRequestBottomSheet({ onFinish, onSeeAll }: FriendRequestBottomSheetProps) {
  const { t } = useTranslation('friend');
  const { data: requests, hasNextPage } = useInfiniteQuery(
    useGetReceivedRequestsInfiniteQueryOptions(),
  );
  const isFinished = requests?.items.length === 0;
  const finish = useEffectEvent(onFinish);

  useEffect(() => {
    if (isFinished) {
      finish();
    }
  }, [isFinished]);

  return (
    <VStack gap={8}>
      <H4 align="center">{t('requestSheet.title')}</H4>
      <Box>
        {requests?.items.map((request) => (
          <ReceivedRequestList.Item key={request.id} request={request} className="px-0" />
        ))}
      </Box>
      {hasNextPage && (
        <TextButton variant="arrow" className="self-center" onPress={onSeeAll}>
          {t('requestSheet.seeAll')}
        </TextButton>
      )}
    </VStack>
  );
}
