import { dateKeySchema } from '@src/shared/date/date-key';
import { z } from 'zod';

export const widgetFeedDateSchema = z.union([dateKeySchema, z.literal('today')]);
export const widgetFeedActionSchema = z.literal('add-todo');

/** 위젯이 여는 곳. URI 모양(외부 계약)은 `widgetNavigationUriSchema`가 읽는다 */
const widgetNavigationDestinationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('feed'),
    date: widgetFeedDateSchema,
    action: widgetFeedActionSchema.nullable(),
  }),
  z.object({ kind: z.literal('todo'), todoId: z.string() }),
]);
export type WidgetNavigationDestination = z.infer<typeof widgetNavigationDestinationSchema>;

export const WidgetNavigationDestinationPolicy = {
  /** 계정 정보가 없는 위젯(로그인 전 화면)의 클릭은 할 일이나 작성 동작 없이 피드만 연다 */
  canOpenWithoutOwner(destination: WidgetNavigationDestination): boolean {
    return destination.kind === 'feed' && destination.action == null;
  },

  /** Android 위젯이 명령을 저장한 뒤 앱을 깨우는 목적지. iOS 위젯 본문 링크와 모양이 같다 */
  isWakeDestination(destination: WidgetNavigationDestination): boolean {
    return (
      destination.kind === 'feed' && destination.date === 'today' && destination.action == null
    );
  },
};
