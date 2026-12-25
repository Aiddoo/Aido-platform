import type {
  PushDeviceResponse,
  ReportPushDeviceInput,
} from '@aido/api/contracts/notification/v1';

import type { PushDevice } from '../domains/push-device.model';
import type { PushPermission } from '../domains/push-permission.model';

const PUSH_PAYLOAD_VERSION = 2;

export function toReportPushDeviceRequest({
  permission,
  token,
}: {
  permission: PushPermission;
  token: string | null;
}): ReportPushDeviceInput {
  return { permission, token, payloadVersion: PUSH_PAYLOAD_VERSION };
}

export function toPushDevice(dto: PushDeviceResponse): PushDevice {
  return { hasActiveToken: dto.hasActiveToken };
}
