import { useUserApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { useTrack } from '@src/shared/analytics';
import { profileFieldSchema } from '@src/shared/analytics/schemas/auth-analytics-payload.schema';
import { mutationOptions, type QueryClient, useQueryClient } from '@tanstack/react-query';

import { type UpdateProfileResult } from '../domains/user.model';
import type { ProfileChange } from '../schemas/update-profile-request.schema';
import {
  beginProfileWrite,
  getCachedMe,
  invalidateMe,
  settleProfileWrite,
  updateMeInCache,
} from './user-cache';
import { USER_MUTATION_KEYS } from './user-mutation-keys';

/** 다른 필드는 진행 중인 저장보다 오래됐을 수 있고 통째로 덮으면 그 저장을 지워 바꾼 필드만 덮는다 */
function writeChangedProfileFields(
  queryClient: QueryClient,
  input: ProfileChange,
  source: UpdateProfileResult,
) {
  updateMeInCache(queryClient, (me) => ({
    ...me,
    ...(input.name != null && { name: source.name }),
    // oxlint-disable-next-line aido/no-strict-nullish -- profileImage null은 사진 지우기다
    ...(input.profileImage !== undefined && { profileImage: source.profileImage }),
  }));
}

export function useUpdateProfileMutationOptions() {
  const userApi = useUserApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();

  return mutationOptions({
    // 오프라인에 멈춰 두면 저장 버튼이 돌기만 한다. 바로 실패해 입력값을 남긴 채 알린다
    networkMode: 'always',
    mutationKey: USER_MUTATION_KEYS.updateProfile(),
    mutationFn: async (input: ProfileChange) => {
      const result = await userApi.updateProfile(input);
      return unwrap(result);
    },
    onMutate: async (input) => {
      const needsRefetch = await beginProfileWrite(queryClient);
      const previousData = getCachedMe(queryClient);
      updateMeInCache(queryClient, (me) => ({
        ...me,
        ...(input.name != null && { name: input.name }),
        // oxlint-disable-next-line aido/no-strict-nullish -- profileImage null은 사진 지우기다
        ...(input.profileImage !== undefined && { profileImage: input.profileImage }),
      }));
      return { previousData, needsRefetch };
    },
    onSuccess: (data, input, { needsRefetch }) => {
      for (const field of profileFieldSchema.options.filter((name) => name in input)) {
        trackEvent('profile_edited', { field });
      }
      settleProfileWrite(queryClient, {
        needsRefetch,
        writeResponse: () => writeChangedProfileFields(queryClient, input, data),
      });
    },
    onError: (_error, input, context) => {
      if (context?.previousData != null) {
        writeChangedProfileFields(queryClient, input, context.previousData);
      }
    },
    onSettled: (_data, error) => {
      if (error != null) {
        invalidateMe(queryClient);
      }
    },
    meta: { errorFeedback: { feature: 'user', fallbackKey: 'user:profile.updateFailed' } },
  });
}
