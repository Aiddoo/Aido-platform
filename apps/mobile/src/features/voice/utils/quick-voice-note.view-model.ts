import { match, P } from 'ts-pattern';

import type { QuickVoiceState } from '../domains/quick-voice.model';

/** 쪽지에서 사람이 골라야 이어지는 상태 */
type QuickVoiceNote = Extract<
  QuickVoiceState,
  {
    status:
      | 'asking-split'
      | 'asking-consent'
      | 'quota-used-up'
      | 'split-failed'
      | 'reviewing'
      | 'adding'
      | 'add-failed'
      | 'limit-reached'
      | 'mic-blocked';
  }
>;

/** 지금 쪽지로 보일 상태. 고르던 할 일은 저장이 끝날 때까지 쪽지를 열어 두고, 고를 것이 없던 저장은 말풍선이 보인다 */
export function findQuickVoiceNote(state: QuickVoiceState): QuickVoiceNote | null {
  return match(state)
    .returnType<QuickVoiceNote | null>()
    .with(
      {
        status: P.union(
          'asking-split',
          'asking-consent',
          'quota-used-up',
          'split-failed',
          'reviewing',
          'add-failed',
          'limit-reached',
          'mic-blocked',
        ),
      },
      (note) => note,
    )
    .with({ status: 'adding' }, (adding) => {
      const chosenCount = adding.adding.review?.plan.form.actions.length ?? 0;
      return 1 < chosenCount ? adding : null;
    })
    .otherwise(() => null);
}
