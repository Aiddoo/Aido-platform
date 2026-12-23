import { TODO_ITEM_LIMITS } from '@aido/api/vocabulary';
import {
  createSubTodoTitles,
  hasSubTodoRoom,
} from '@src/features/planning/todo/domains/sub-todo.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  CloseIcon,
  HStack,
  IconButton,
  PlusIcon,
  Text,
  TextArea,
  VStack,
} from '@src/shared/ui';
import { dropRightWhile, isEqual } from 'es-toolkit';
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react';
import type { TextInputInstance } from 'react-native';

const LINE_BREAK = /\r?\n/u;
const ROW_ICON_SIZE = 16;
const REMOVE_HIT_SLOP = 8;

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
    <VStack gap={4} testID="todo-add-sub-todos">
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
        <Text size="e1" shade={6}>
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
  onChange: (text: string) => void;
  onSubmit: () => void;
  onEmptyBackspace: () => void;
  onRemove: () => void;
}

SubTodoTitlesInput.Item = function Item({
  ref,
  title,
  position,
  isNewRow,
  onChange,
  onSubmit,
  onEmptyBackspace,
  onRemove,
}: SubTodoTitlesInputItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ROW_ICON_SIZE);

  return (
    <HStack gap={8} align="center" className="min-h-9">
      {isNewRow ? (
        <PlusIcon width={iconSize} height={iconSize} colorClassName="text-gray-5" />
      ) : (
        <Box
          className="rounded-full border border-gray-4"
          style={{ width: iconSize, height: iconSize }}
        />
      )}
      <TextArea
        ref={ref}
        variant="bare"
        shouldGrowWithContent
        shouldPreserveErrorSpace={false}
        textSize="b3"
        placeholder={isNewRow ? t('subTodo.addItem') : undefined}
        accessibilityLabel={isNewRow ? t('subTodo.addItem') : t('subTodo.inputLabel', { position })}
        value={title}
        onChange={onChange}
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
      {!isNewRow && (
        <IconButton
          icon={<CloseIcon width={iconSize} height={iconSize} colorClassName="text-gray-5" />}
          accessibilityLabel={t('subTodo.remove', { position })}
          hitSlop={REMOVE_HIT_SLOP}
          className="min-h-7 min-w-7"
          onPress={onRemove}
          testID={`todo-add-sub-todo-remove-${position}`}
        />
      )}
    </HStack>
  );
};
