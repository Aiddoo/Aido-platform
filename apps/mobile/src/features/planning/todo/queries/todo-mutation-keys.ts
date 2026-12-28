export const TODO_MUTATION_KEYS = {
  all: ['todo', 'mutation'] as const,
  /** 목록을 낙관적으로 고치는 뮤테이션 전부 */
  listWrites: () => [...TODO_MUTATION_KEYS.all, 'list-write'] as const,
  /** 그중 완료 기록(달력·위젯·시작 체크리스트)까지 바꾸는 것 */
  completionWrites: () => [...TODO_MUTATION_KEYS.listWrites(), 'completion'] as const,
  subTodoCompletionWrites: () =>
    [...TODO_MUTATION_KEYS.listWrites(), 'sub-todo-completion'] as const,
  /** 여러 개를 한 번에 만들기. 묶음 정리가 묶음 밖 쓰기로 세지 않게 `listWrites`에 넣지 않는다 */
  batchCreate: () => [...TODO_MUTATION_KEYS.all, 'batch-create'] as const,
  /** 여러 개의 일정을 한 번에 옮기기. 같은 까닭으로 `listWrites`에 넣지 않는다 */
  batchSchedule: () => [...TODO_MUTATION_KEYS.all, 'batch-schedule'] as const,
} as const;
