import { z } from 'zod';

/** 서버가 마지막으로 받은 이 기기의 토큰 상태 */
const pushDeviceSchema = z.object({
  hasActiveToken: z.boolean(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;
