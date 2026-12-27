import { TodoCreateBottomSheet } from '@src/features/planning/composer/components/todo-create-bottom-sheet';
import {
  todoCreateParamsSchema,
  todoSheetDateParamsSchema,
} from '@src/features/planning/todo/schemas/todo-params.schema';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import { SheetRouteScreen } from '@src/shared/ui';
import { useEffect } from 'react';

export default function TodoCreateSheetScreen() {
  const [{ startVoice }] = useRouteParams(todoCreateParamsSchema);

  if (startVoice != null) {
    return <QuickVoiceRedirect />;
  }
  return (
    <SheetRouteScreen>
      <TodoCreateBottomSheet />
    </SheetRouteScreen>
  );
}

/** 말로 추가하는 옛 주소. `<Redirect>`는 탭 묶음을 하나 더 쌓아, 아래 깔린 할 일 화면으로 돌아가 고양이가 듣게 한다 */
function QuickVoiceRedirect() {
  const [{ date }] = useRouteParams(todoSheetDateParamsSchema);

  useEffect(() => {
    dismissToTab({
      pathname: '/feed',
      params: { action: 'add-voice-todo', ...(date != null && { date }) },
    });
  }, [date]);

  return null;
}
