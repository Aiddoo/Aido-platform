import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowLeftIcon,
  Button,
  ChoiceOption,
  HStack,
  IconButton,
  Text,
  VStack,
} from '@src/shared/ui';
import { RadioGroup } from 'heroui-native';
import { useState } from 'react';

import type { TodoEditScope } from '../domains/todo-repeat.model';

const BACK_ICON_SIZE = 20;

interface TodoScopeSelectProps<TScope extends TodoEditScope> {
  action: 'edit' | 'delete';
  /** 범위를 정하는 할 일의 날짜(YYYY-MM-DD). 설명에 "n월 n일"로 보인다 */
  date: DateKey;
  /** 보일 범위. 첫 범위를 골라 둔다. 규칙 없는 묶음의 삭제는 이후가 없다 */
  scopes: readonly TScope[];
  onChange: (scope: TScope) => void;
  onBack: () => void;
}

/** 반복 할 일의 어디까지 바꾸거나 지울지. 줄은 고르기만 하고 아래 버튼을 눌러야 적용된다 */
export function TodoScopeSelect<TScope extends TodoEditScope>({
  action,
  date,
  scopes,
  onChange,
  onBack,
}: TodoScopeSelectProps<TScope>) {
  const { t } = useTranslation(['todo', 'common']);
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const [selectedScope, setSelectedScope] = useState(scopes.at(0));
  const isDelete = action === 'delete';
  const dateLabel = formatYearAwareDateKeyLabel(date, todayKey, dateFormatContext);
  const canSelect = (target: TodoEditScope) => scopes.some((scope) => scope === target);

  return (
    <VStack gap={16} testID="todo-scope-select">
      <HStack align="center" gap={4}>
        <IconButton
          accessibilityLabel={t('common:actions.goBack')}
          className="-ml-3"
          icon={
            <ArrowLeftIcon
              width={fontScaledSize(BACK_ICON_SIZE)}
              height={fontScaledSize(BACK_ICON_SIZE)}
              colorClassName="text-foreground"
            />
          }
          onPress={onBack}
        />
        <Text size="t3" weight="bold" className="shrink">
          {isDelete ? t('scope.deleteTitle') : t('scope.editTitle')}
        </Text>
      </HStack>

      <RadioGroup
        value={selectedScope}
        onValueChange={(value) => setSelectedScope(scopes.find((scope) => scope === value))}
        className="gap-3"
      >
        {canSelect('THIS_ONLY') && (
          <ChoiceOption
            value="THIS_ONLY"
            title={t('scope.thisOnly')}
            description={t(isDelete ? 'scope.deleteThisOnlyHint' : 'scope.editThisOnlyHint', {
              date: dateLabel,
            })}
            testID="todo-scope-this-only"
          />
        )}
        {canSelect('THIS_AND_FOLLOWING') && (
          <ChoiceOption
            value="THIS_AND_FOLLOWING"
            title={t('scope.thisAndFollowing')}
            description={t(isDelete ? 'scope.deleteFollowingHint' : 'scope.editFollowingHint', {
              date: dateLabel,
            })}
            testID="todo-scope-this-and-following"
          />
        )}
        {canSelect('ALL') && (
          <ChoiceOption
            value="ALL"
            tone="danger"
            title={t('scope.allRepeats')}
            description={t('scope.deleteAllHint')}
            testID="todo-scope-all"
          />
        )}
      </RadioGroup>

      <Button
        testID="todo-scope-submit"
        variant={isDelete ? 'danger' : 'primary'}
        isDisabled={selectedScope == null}
        onPress={() => {
          if (selectedScope != null) {
            onChange(selectedScope);
          }
        }}
      >
        {isDelete ? t('actions.delete') : t('actions.changeSubmit')}
      </Button>
    </VStack>
  );
}
