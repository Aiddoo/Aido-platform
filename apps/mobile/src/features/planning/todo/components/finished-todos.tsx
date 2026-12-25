import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useTranslation } from '@src/shared/i18n';
import { Box, HeightReveal, HStack, ScallopedShape } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { partition, range } from 'es-toolkit';
import { useState } from 'react';
import Animated, { FadeIn, LayoutAnimationConfig } from 'react-native-reanimated';

import type { Todo } from '../domains/todo.model';
import { useVisibleTodos } from '../hooks/use-visible-todos';
import { isTodoExpanded } from '../utils/todo-group.view-model';
import { TODO_STAMP_SIZE_PT } from '../utils/todo-row.geometry';
import { TodoFoldRow } from './todo-fold-row';
import { TodoGroupRow, type RenderTodoRow, type TodoGroupRowProps } from './todo-group-row';
import { TodoStamp } from './todo-stamp';

/** 내려온 줄은 미끄러지지 않고 나타난다. 위 목록과 부모가 달라 이어서 움직일 수 없다 */
const SETTLED_ENTERING = {
  full: FadeIn.duration(ANIMATION.durationMs.normal),
  light: FadeIn.duration(ANIMATION.durationMs.fast),
  still: undefined,
} as const satisfies Record<EffectLevel, FadeIn | undefined>;

interface FinishedTodosProps extends Pick<TodoGroupRowProps, 'onExpandedChange'> {
  todos: Todo[];
  /** 화면을 열 때 이미 끝나 있어 한 줄로 접어 둔 할 일 */
  foldedIds: ReadonlySet<number>;
  /** 도장 묶음의 색. 카테고리 색이다 */
  color: string;
  expandedById: Readonly<Record<number, boolean>>;
  children: RenderTodoRow;
}

/** 카테고리 아래로 내려간 끝낸 할 일. 순서를 옮기지 않아 끌기 목록 밖의 평범한 줄이다 */
export function FinishedTodos({
  todos,
  foldedIds,
  color,
  expandedById,
  onExpandedChange,
  children,
}: FinishedTodosProps) {
  const effectLevel = useEffectLevel();
  const [foldedTodos, settledTodos] = partition(todos, (todo) => foldedIds.has(todo.id));

  return (
    <LayoutAnimationConfig skipEntering>
      {settledTodos.map((todo) => (
        <Animated.View key={todo.id} entering={SETTLED_ENTERING[effectLevel]}>
          <TodoGroupRow
            todo={todo}
            isExpanded={isTodoExpanded(todo, expandedById)}
            onExpandedChange={onExpandedChange}
          >
            {children}
          </TodoGroupRow>
        </Animated.View>
      ))}
      {0 < foldedTodos.length && (
        <FoldedTodos
          todos={foldedTodos}
          color={color}
          expandedById={expandedById}
          onExpandedChange={onExpandedChange}
        >
          {children}
        </FoldedTodos>
      )}
    </LayoutAnimationConfig>
  );
}

/** "끝낸 일 n개" 한 줄. 누르면 그 위로 펼친다 */
function FoldedTodos({
  todos,
  color,
  expandedById,
  onExpandedChange,
  children,
}: Omit<FinishedTodosProps, 'foldedIds'>) {
  const { t } = useTranslation('todo');
  const [isOpen, setIsOpen] = useState(false);
  const { visibleTodos, hiddenTodoCount, firstShownTodoId, hasRevealedTodo, showMore } =
    useVisibleTodos(todos);
  const [wasRevealed, setWasRevealed] = useState(false);

  // 접힌 할 일을 밝히면 그 줄로 스크롤할 수 있게 연다. 그 뒤에는 다시 접을 수 있다
  if (hasRevealedTodo !== wasRevealed) {
    setWasRevealed(hasRevealedTodo);
    setIsOpen(isOpen || hasRevealedTodo);
  }

  return (
    <>
      <HeightReveal isOpen={isOpen}>
        {visibleTodos.map((todo) => (
          <TodoGroupRow
            key={todo.id}
            todo={todo}
            isExpanded={isTodoExpanded(todo, expandedById)}
            onExpandedChange={onExpandedChange}
            shouldTakeFocus={todo.id === firstShownTodoId}
          >
            {children}
          </TodoGroupRow>
        ))}
        {0 < hiddenTodoCount && (
          <TodoFoldRow label={t('list.showMore', { count: hiddenTodoCount })} onPress={showMore} />
        )}
      </HeightReveal>
      <TodoFoldRow
        label={isOpen ? t('list.fold') : t('list.finished', { count: todos.length })}
        leading={isOpen ? undefined : <StampPile color={color} />}
        isExpanded={isOpen}
        onPress={() => setIsOpen(!isOpen)}
      />
    </>
  );
}

const PILED_STAMP_COUNT = 3;
/** 겹친 도장이 옆으로 드러나는 폭 */
const PILED_STAMP_PEEK_PT = 9;

/** 끝낸 도장 셋이 겹친 그림. 맨 위 하나만 체크를 보인다 */
function StampPile({ color }: { color: string }) {
  const sizePt = TODO_STAMP_SIZE_PT.md;

  return (
    <HStack>
      {range(PILED_STAMP_COUNT).map((index) => {
        const isTop = index === PILED_STAMP_COUNT - 1;
        return (
          <Box
            key={index}
            className={cn('rounded-full bg-background', !isTop && 'opacity-55')}
            style={{ marginLeft: index === 0 ? 0 : PILED_STAMP_PEEK_PT - sizePt }}
          >
            {isTop ? (
              <TodoStamp isDone color={color} />
            ) : (
              <ScallopedShape size={sizePt} color={color} />
            )}
          </Box>
        );
      })}
    </HStack>
  );
}
