import { useAppLifecycle, useSignOutEpoch } from '@src/bootstrap/providers/di-context';
import { useEffect, useEffectEvent } from 'react';

type MicrophoneLeaveReason = 'app-background' | 'signed-out';

/** 화면이 그대로 떠 있어도 마이크를 바로 놓아야 하는 때를 알린다. 화면이 내려가는 것은 부른 훅이 스스로 정리한다 */
export function useOnMicrophoneLeave(onLeave: (reason: MicrophoneLeaveReason) => void) {
  const appLifecycle = useAppLifecycle();
  const signOutEpoch = useSignOutEpoch();
  const handleLeave = useEffectEvent(onLeave);

  useEffect(
    () =>
      appLifecycle.subscribe((nextState) => {
        if (nextState === 'background') {
          handleLeave('app-background');
        }
      }),
    [appLifecycle],
  );

  useEffect(() => signOutEpoch.subscribe(() => handleLeave('signed-out')), [signOutEpoch]);
}
