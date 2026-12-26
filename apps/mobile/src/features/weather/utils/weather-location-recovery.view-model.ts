import type { LocationUnavailableReason } from '../domains/location-reading.model';

/** `notRegistered`는 위치는 찾았는데 서버에 등록하지 못한 것이다 */
export type LocationRecoveryReason = LocationUnavailableReason | 'notRegistered';

const COPY = {
  servicesOff: {
    title: 'locationRecovery.servicesOff.title',
    description: 'locationRecovery.servicesOff.description',
    savedLocationNotice: 'locationRecovery.servicesOff.savedLocationNotice',
    action: 'locationRecovery.servicesOff.action',
  },
  notFound: {
    title: 'locationRecovery.notFound.title',
    description: 'locationRecovery.notFound.description',
    savedLocationNotice: 'locationRecovery.notFound.savedLocationNotice',
    action: 'locationRecovery.notFound.action',
  },
  notRegistered: {
    title: 'screen.loadFailed',
    description: 'locationRecovery.notRegistered.description',
    savedLocationNotice: 'locationRecovery.notRegistered.savedLocationNotice',
    action: 'locationRecovery.notRegistered.action',
  },
} as const satisfies Record<LocationRecoveryReason, object>;

/** 찾는 동안은 버튼 글자만 바꿔 크기를 지키고 지금 하는 일을 알린다 */
export function getLocationRecoveryCopy({
  reason,
  isFinding,
}: {
  reason: LocationRecoveryReason;
  isFinding: boolean;
}) {
  const copy = COPY[reason];
  return { ...copy, action: isFinding ? ('locationRecovery.finding' as const) : copy.action };
}
