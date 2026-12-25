import { TODO_ITEM_LIMITS } from '@aido/api/vocabulary';
import { TodoStamp } from '@src/features/planning/todo/components/todo-stamp';
import {
  createSubTodoTitles,
  hasSubTodoRoom,
} from '@src/features/planning/todo/domains/sub-todo.model';
import {
  getFirstLineInset,
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
  TODO_STAMP_SIZE_PT,
} from '@src/features/planning/todo/utils/todo-row.geometry';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  Box,
  CloseIcon,
  getTextMetrics,
  HStack,
  IconButton,
  PlusIcon,
  Text,
  TextArea,
  ThreadLine,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { dropRightWhile, isEqual } from 'es-toolkit';
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';

const LINE_BREAK = /\r?\n/u;
const PLUS_ICON_SIZE = 14;
const REMOVE_ICON_SIZE = 16;
const ROW_HEIGHT_PT = TODO_FIRST_LINE_HEIGHT_PT.sm;
const STAMP_SIZE_PT = TODO_STAMP_SIZE_PT.sm;
/** 제목 아래에서 내려와 왼쪽 여백 24 뒤의 도장에 닿는 실. 도장 테두리와 2 겹쳐 틈이 보이지 않는다 */
const THREAD = { x: 8, toX: 26, y: ROW_HEIGHT_PT / 2 } as const;

export interface SubTodoTitlesInputHandle {
  /** 새 하위 할 일을 쓰는 마지막 칸에 커서를 둔다 */
  focusNewRow: () => void;
}

interface SubTodoTitlesInputProps {
  ref?: Ref<SubTodoTitlesInputHandle>;
  value: readonly string[];
  onChange: (titles: string[]) => void;
  /** "더 보기"에서 골라 처음 보일 때 새 칸에 커서를 둔다. 초안·복제로 채워 열 때는 제목 칸이 먼저다 */
  isFocusedOnMount: boolean;
  /** 첫 칸이 빈 채로 지우기를 눌렀다. 작성 창은 제목 칸으로 돌아간다 */
  onLeave: () => void;
}

/** 할 일을 만들면서 함께 쓰는 하위 할 일. 줄바꿈은 다음 칸으로, 빈 칸에서 지우기는 앞 칸으로 간다 */
export function SubTodoTitlesInput({
  ref,
  value,
  onChange,
  isFocusedOnMount,
  onLeave,
}: SubTodoTitlesInputProps) {
  const { t } = useTranslation('todo');
  const inputsRef = useRef(new Map<number, TextInputInstance>());
  const pendingFocusIndexRef = useRef<number | null>(isFocusedOnMount ? value.length : null);
  // 마지막 빈 칸에 쓰기 시작하면 그 칸이 그대로 하위 할 일이 된다. 칸을 새로 만들지 않아 커서와 키보드가 튀지 않는다
  const rows = hasSubTodoRoom(value.length) ? [...value, ''] : value;

  useImperativeHandle(ref, () => ({
    focusNewRow: () => inputsRef.current.get(rows.length - 1)?.focus(),
  }));

  // 칸 수가 바뀐 뒤에 옮긴다. 아직 없는 칸에는 포커스할 수 없다
  useEffect(() => {
    const index = pendingFocusIndexRef.current;
    if (index == null) {
      return;
    }
    pendingFocusIndexRef.current = null;
    inputsRef.current.get(Math.min(index, rows.length - 1))?.focus();
  });

  const commit = (nextTitles: string[], focusIndex: number) => {
    if (isEqual(nextTitles, value)) {
      inputsRef.current.get(Math.min(focusIndex, rows.length - 1))?.focus();

      return;
    }
    pendingFocusIndexRef.current = focusIndex;
    onChange(nextTitles);
  };

  const handleChange = (index: number, text: string) => {
    const lines = text.split(LINE_BREAK);
    const [firstLine = ''] = lines;
    if (lines.length === 1) {
      onChange(
        dropRightWhile(
          [...value.slice(0, index), firstLine, ...value.slice(index + 1)],
          (title) => title === '',
        ),
      );

      return;
    }
    // 여러 줄을 붙여 넣으면 줄마다 하위 할 일 하나다
    const pasted = createSubTodoTitles(lines);
    commit(
      createSubTodoTitles([...value.slice(0, index), ...pasted, ...value.slice(index + 1)]),
      index + pasted.length,
    );
  };

  const handleSubmit = (index: number) => {
    if ((rows[index] ?? '').trim() === '') {
      return;
    }
    const filledBefore = rows.slice(0, index + 1).filter((title) => title.trim() !== '').length;
    commit(
      value.filter((title) => title.trim() !== ''),
      filledBefore,
    );
  };

  const handleEmptyBackspace = (index: number) => {
    const rest = value.filter((_, rowIndex) => rowIndex !== index);
    if (index > 0) {
      commit(rest, index - 1);

      return;
    }
    if (rest.length === 0) {
      onLeave();

      return;
    }
    commit(rest, 0);
  };

  return (
    <VStack testID="todo-add-sub-todos">
      {rows.map((title, index) => {
        const isNewRow = index === value.length;

        return (
          <SubTodoTitlesInput.Item
            // 칸은 자리로 구분한다. 글자가 key에 들어가면 칠 때마다 칸이 다시 마운트돼 키보드가 내려간다
            key={index}
            ref={(input) => {
              if (input == null) {
                inputsRef.current.delete(index);
              } else {
                inputsRef.current.set(index, input);
              }
            }}
            title={title}
            position={index + 1}
            isNewRow={isNewRow}
            hasMore={index < rows.length - 1}
            onChange={(text) => handleChange(index, text)}
            onSubmit={() => handleSubmit(index)}
            onEmptyBackspace={() => handleEmptyBackspace(index)}
            onRemove={() =>
              commit(
                value.filter((_, rowIndex) => rowIndex !== index),
                index,
              )
            }
          />
        );
      })}
      {!hasSubTodoRoom(value.length) && (
        <Text size="e1" color="muted" className="py-2 pl-14">
          {t('subTodo.limitReached', { limit: TODO_ITEM_LIMITS.MAX_PER_TODO })}
        </Text>
      )}
    </VStack>
  );
}

interface SubTodoTitlesInputItemProps {
  ref: Ref<TextInputInstance>;
  title: string;
  /** 스크린리더가 읽는 순서(1부터) */
  position: number;
  isNewRow: boolean;
  /** 아래에 줄이 더 있어 실이 이어 내려간다 */
  hasMore: boolean;
  onChange: (text: string) => void;
  onSubmit: () => void;
  onEmptyBackspace: () => void;
  onRemove: () => void;
}

function SubTodoTitlesInputItem({
  ref,
  title,
  position,
  isNewRow,
  hasMore,
  onChange,
  onSubmit,
  onEmptyBackspace,
  onRemove,
}: SubTodoTitlesInputItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const { fontScale } = useFontScale();
  const [isFocused, setIsFocused] = useState(false);
  const canRemove = !isNewRow && isFocused;

  return (
    <Box>
      <ThreadLine.Branch {...THREAD} hasMore={hasMore} />
      {/* 긴 제목이 여러 줄이 돼도 도장은 피드처럼 첫 줄에 맞춘다 */}
      <HStack gap={TODO_STAMP_GAP_PT} align="start" className="pl-6">
        <Box className="justify-center" style={{ height: ROW_HEIGHT_PT }}>
          {isNewRow ? (
            <Box
              className="items-center justify-center rounded-full bg-default"
              style={{ width: STAMP_SIZE_PT, height: STAMP_SIZE_PT }}
            >
              <PlusIcon
                width={fontScaledSize(PLUS_ICON_SIZE)}
                height={fontScaledSize(PLUS_ICON_SIZE)}
                colorClassName="text-muted"
              />
            </Box>
          ) : (
            <TodoStamp size="sm" isDone={false} />
          )}
        </Box>
        <Box
          flex={1}
          style={{
            paddingVertical: getFirstLineInset(
              ROW_HEIGHT_PT,
              getTextMetrics('b3', fontScale).lineHeight,
            ),
          }}
        >
          <TextArea
            ref={ref}
            variant="row"
            shouldPreserveErrorSpace={false}
            placeholder={isNewRow ? t('subTodo.addItem') : undefined}
            accessibilityLabel={
              isNewRow ? t('subTodo.addItem') : t('subTodo.inputLabel', { position })
            }
            value={title}
            onChange={onChange}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={onSubmit}
            onKeyPress={({ nativeEvent }) => {
              // 글자가 남아 있을 때의 지우기는 칸이 처리한다. 이미 빈 칸에서 누른 지우기만 앞 칸으로 간다
              if (nativeEvent.key === 'Backspace' && title === '') {
                onEmptyBackspace();
              }
            }}
            testID={`todo-add-sub-todo-input-${position}`}
          />
        </Box>
        {/* 쓰는 줄에서만 보인다. 자리는 늘 잡아 두어 줄을 옮겨도 글이 다시 접히지 않는다 */}
        <IconButton
          icon={
            <CloseIcon
              width={fontScaledSize(REMOVE_ICON_SIZE)}
              height={fontScaledSize(REMOVE_ICON_SIZE)}
              colorClassName="text-muted"
            />
          }
          accessibilityLabel={t('subTodo.remove', { position })}
          accessibilityElementsHidden={!canRemove}
          importantForAccessibility={canRemove ? 'auto' : 'no-hide-descendants'}
          pointerEvents={canRemove ? 'auto' : 'none'}
          className={cn(!canRemove && 'opacity-0')}
          onPress={onRemove}
          testID={`todo-add-sub-todo-remove-${position}`}
        />
      </HStack>
    </Box>
  );
}
SubTodoTitlesInput.Item = SubTodoTitlesInputItem;
