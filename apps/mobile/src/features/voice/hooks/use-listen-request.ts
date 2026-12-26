import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useFeedAction, useFeedYearView } from '@src/features/planning/todo/hooks/use-feed-params';
import { useEffect, useEffectEvent } from 'react';

interface UseListenRequestOptions {
  /** 듣기를 시작할 수 있는 자리다 */
  isHere: boolean;
  onListen: () => void;
}

/** 새 기능 소개와 링크가 보낸 "말로 추가" 요청을 받아 듣기를 시작한다. 한 해 보기는 닫고, 덮은 것이 있으면 걷힐 때까지 기다린다 */
export function useListenRequest({ isHere, onListen }: UseListenRequestOptions) {
  const accountId = useMyAccountId();
  const [action, setAction] = useFeedAction();
  const [isYearView, { setIsYearView }] = useFeedYearView();
  const isRequested = action === 'add-voice-todo';
  // 계정을 모르면 들은 말을 기기에 남길 수 없다
  const isReady = isHere && accountId != null;

  const showMyList = useEffectEvent(() => setIsYearView(false));
  const listen = useEffectEvent(() => {
    setAction(undefined);
    onListen();
  });

  useEffect(() => {
    if (isRequested && isYearView) {
      showMyList();
    }
  }, [isRequested, isYearView]);

  useEffect(() => {
    if (!isRequested || !isReady) {
      return;
    }
    const frameId = requestAnimationFrame(() => listen());

    return () => cancelAnimationFrame(frameId);
  }, [isRequested, isReady]);
}
