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
import { getFoldedTodoIds, isTodoExpanded } from '../utils/todo-group.view-model';
import { TODO_STAMP_SIZE_PT } from '../utils/todo-row.geometry';
import { MyTodoRow, type MyTodoRowProps } from './my-todo-row';
import { TodoFoldRow } from './todo-fold-row';
import { TodoStamp } from './todo-stamp';

/** 내려온 줄은 미끄러지지 않고 나타난다. 위 목록과 부모가 달라 이어서 움직일 수 없다 */
const SETTLED_ENTERING = {
  full: FadeIn.duration(ANIMATION.durationMs.normal),
  light: FadeIn.duration(ANIMATION.durationMs.fast),
  still: undefined,
} as const satisfies Record<EffectLevel, FadeIn | undefined>;

interface FinishedTodosProps extends Pick<
  MyTodoRowProps,
  'date' | 'timeFormat' | 'isPushOff' | 'onOpenDetail' | 'onExpandedChange'
> {
  /** 한 카테고리의 끝낸 할 일 */
  todos: Todo[];
  expandedById: Readonly<Record<number, boolean>>;
}

/** 카테고리 아래로 내려간 끝낸 할 일. 순서를 옮기지 않아 끌기 목록 밖의 평범한 줄이다 */
export function FinishedTodos({ todos, expandedById, ...rowProps }: FinishedTodosProps) {
  const { t } = useTranslation('todo');
  const effectLevel = useEffectLevel();
  const [foldedIds] = useState(() => getFoldedTodoIds(todos));
  const [foldedTodos, settledTodos] = partition(todos, (todo) => foldedIds.has(todo.id));
  const { visibleTodos, hiddenTodoCount, firstShownTodoId, hasRevealedTodo, showMore } =
    useVisibleTodos(foldedTodos);
  const [firstFoldedTodo] = foldedTodos;
  const [isOpen, setIsOpen] = useState(false);
  const [wasRevealed, setWasRevealed] = useState(false);

  // 접힌 할 일을 밝히면 그 줄로 스크롤할 수 있게 연다. 그 뒤에는 다시 접을 수 있다
  if (hasRevealedTodo !== wasRevealed) {
    setWasRevealed(hasRevealedTodo);
    setIsOpen(isOpen || hasRevealedTodo);
  }

  return (
    <LayoutAnimationConfig skipEntering>
      {settledTodos.map((todo) => (
        <Animated.View key={todo.id} entering={SETTLED_ENTERING[effectLevel]}>
          <FinishedTodoRow
            todo={todo}
            isExpanded={isTodoExpanded(todo, expandedById)}
            {...rowProps}
          />
        </Animated.View>
      ))}

      <HeightReveal isOpen={isOpen}>
        {visibleTodos.map((todo) => (
          <FinishedTodoRow
            key={todo.id}
            todo={todo}
            isExpanded={isTodoExpanded(todo, expandedById)}
            shouldTakeFocus={todo.id === firstShownTodoId}
            {...rowProps}
          />
        ))}
        {0 < hiddenTodoCount && (
          <TodoFoldRow label={t('list.showMore', { count: hiddenTodoCount })} onPress={showMore} />
        )}
      </HeightReveal>
      {firstFoldedTodo != null && (
        <TodoFoldRow
          label={isOpen ? t('list.fold') : t('list.finished', { count: foldedTodos.length })}
          leading={isOpen ? undefined : <StampPile color={firstFoldedTodo.category.color} />}
          isExpanded={isOpen}
          onPress={() => setIsOpen(!isOpen)}
        />
      )}
    </LayoutAnimationConfig>
  );
}

/** 받은 값을 하나씩 적어, 하나를 체크해도 바뀐 것이 없는 끝낸 줄은 다시 그리지 않는다 */
function FinishedTodoRow({
  todo,
  date,
  timeFormat,
  isPushOff,
  onOpenDetail,
  isExpanded,
  onExpandedChange,
  shouldTakeFocus,
}: MyTodoRowProps) {
  return (
    <MyTodoRow
      todo={todo}
      date={date}
      timeFormat={timeFormat}
      isPushOff={isPushOff}
      onOpenDetail={onOpenDetail}
      isExpanded={isExpanded}
      onExpandedChange={onExpandedChange}
      shouldTakeFocus={shouldTakeFocus}
    />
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
