import type { LocationUnavailableReason } from '../domains/location-reading.model';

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
} as const satisfies Record<LocationUnavailableReason, object>;

/** 찾는 동안은 버튼 글자만 바꿔 크기를 지키고 지금 하는 일을 알린다 */
export function getLocationRecoveryCopy({
  reason,
  isFinding,
}: {
  reason: LocationUnavailableReason;
  isFinding: boolean;
}) {
  const copy = COPY[reason];
  return { ...copy, action: isFinding ? ('locationRecovery.finding' as const) : copy.action };
}
