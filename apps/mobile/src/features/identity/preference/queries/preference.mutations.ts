import { usePreferenceApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { useTrack } from '@src/shared/analytics';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';
import { pickBy } from 'es-toolkit';
import { isMatch } from 'es-toolkit/compat';

import { PREFERENCE_SETTINGS, type PreferenceChange } from '../schemas/preference-request.schema';
import {
  cancelPreference,
  getCachedPreference,
  invalidatePreference,
  settlePreferenceWrite,
  setPreferenceInCache,
} from './preference-cache';
import { PREFERENCE_MUTATION_KEYS } from './preference-mutation-keys';

type PreferenceToggle = keyof PreferenceChange | 'weatherEnabled';

type UpdatePreferenceVariables = PreferenceChange & {
  /** 여러 필드를 한 번에 바꾸는 토글을 설정 하나로 집계할 때 쓴다. */
  trackAs?: { setting: 'weatherEnabled'; value: boolean };
};

interface UpdatePreferenceOptions {
  /** 잠그지 않는 토글이 넘긴다. 같은 토글의 연타를 누른 차례대로 하나씩 보내 서버에도 마지막 값이 남는다 */
  toggle?: PreferenceToggle;
}

export function useUpdatePreferenceMutationOptions({ toggle }: UpdatePreferenceOptions = {}) {
  const preferenceApi = usePreferenceApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();

  return mutationOptions({
    // 연결이 없을 때 요청을 쥐고 기다리면 낙관적으로 바꾼 토글이 잠긴 채 남는다. 바로 실패해 되돌린다
    networkMode: 'always',
    scope: toggle == null ? undefined : { id: `preference:${toggle}` },
    mutationKey: PREFERENCE_MUTATION_KEYS.writes(),
    mutationFn: async ({ trackAs: _trackAs, ...change }: UpdatePreferenceVariables) =>
      unwrap(await preferenceApi.updatePreference(change)),
    onMutate: async ({ trackAs: _trackAs, ...change }) => {
      const startedWithOthers = !isLastMutation(queryClient, PREFERENCE_MUTATION_KEYS.writes());
      await cancelPreference(queryClient);
      const previousData = getCachedPreference(queryClient);
      setPreferenceInCache(queryClient, (preference) => ({ ...preference, ...change }));
      return { previousData, startedWithOthers };
    },
    onSuccess: (data, { trackAs, ...change }, { startedWithOthers }) => {
      if (trackAs != null) {
        trackEvent('settings_changed', { setting: trackAs.setting, value: `${trackAs.value}` });
      } else {
        for (const setting of PREFERENCE_SETTINGS) {
          const value = change[setting];
          if (value != null) {
            trackEvent('settings_changed', { setting, value: `${value}` });
          }
        }
      }
      // 혼자 끝난 저장은 응답을 바로 써 깜빡임을 막는다. 겹쳤으면 응답이 서버 처리 순서와 달라 다시 받는다
      settlePreferenceWrite(queryClient, { saved: data, startedWithOthers });
    },
    // 서버가 거절한 값(PREFERENCE_1701 프리미엄 전용 시각, 1702 시간 범위)은 전역 피드백이 카탈로그 문구로 알린다
    onError: (_error, { trackAs: _trackAs, ...change }, context) => {
      // 스냅샷을 통째로 덮으면 함께 진행 중인 다른 토글을 지운다. 이 저장이 바꾼 필드만 되돌리고,
      // 그 사이 같은 토글을 다시 눌러 값이 달라졌으면 마지막에 누른 값을 둔다
      const previousData = context?.previousData;
      if (previousData != null) {
        setPreferenceInCache(queryClient, (preference) =>
          isMatch(preference, change)
            ? { ...preference, ...pickBy(previousData, (_value, key) => key in change) }
            : preference,
        );
      }
    },
    onSettled: (_data, error) => {
      // 실패가 섞이면 되돌린 값이 서버와 다를 수 있다. 마지막 저장이 끝날 때 서버 값으로 맞춘다
      if (error != null && isLastMutation(queryClient, PREFERENCE_MUTATION_KEYS.writes())) {
        invalidatePreference(queryClient);
      }
    },
    meta: { errorFeedback: { feature: 'user', fallbackKey: 'auth:toasts.settingsChangeFailed' } },
  });
}
