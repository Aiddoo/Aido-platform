import { createTodoFormValues } from '@src/features/planning/todo/__tests__/todo.fixtures';

import { todoCreateDraftSchema } from './todo-create-draft.schema';

describe('todoCreateDraftSchema', () => {
  it('우선순위·알림 칸이 없던 옛 초안은 버리지 않고 빈 칸을 기본값으로 채운다', () => {
    // Given
    const {
      priority: _priority,
      reminderMinutes: _reminderMinutes,
      ...oldFields
    } = createTodoFormValues({ title: '장보기' });
    const oldDraft = {
      ...oldFields,
      subTodoTitles: ['우유'],
      titleSchedule: null,
      ignoredTitleTexts: [],
    };

    // When
    const draft = todoCreateDraftSchema.parse(oldDraft);

    // Then
    expect(draft).toEqual({ ...oldDraft, priority: 'NONE', reminderMinutes: null });
  });
});
