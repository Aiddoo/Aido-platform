import { useTranslation } from '@src/shared/i18n';
import {
  BlockedDuoIcon,
  DuplicateDuoIcon,
  EditDuoIcon,
  HStack,
  ReportDuoIcon,
  SettingsListGroup,
  Text,
  TrashDuoIcon,
  VStack,
} from '@src/shared/ui';
import type { NamedAccessibilityAction } from '@src/shared/utils/accessibility-actions';

import type { TodoComment } from '../domains/todo-comment.model';
import type { TodoCommentActions } from '../hooks/use-todo-comment-actions';
import { TodoCommentAuthorAvatar } from './todo-comment-author-avatar';

interface TodoCommentActionsBottomSheetProps {
  comment: TodoComment;
  actions: TodoCommentActions;
  /** 고른 일. 시트가 닫히기 시작한 뒤에 부르는 쪽이 한다 */
  onChange: (action: NamedAccessibilityAction) => void;
}

/** ⋯와 길게 누르기가 여는 댓글 메뉴. 맨 위에 어떤 댓글인지 보인다. 주소가 아니라 `useOpenSheet`로 열어 뒤 화면의 작성기가 그대로 남는다 */
export function TodoCommentActionsBottomSheet({
  comment,
  actions,
  onChange,
}: TodoCommentActionsBottomSheetProps) {
  const { t } = useTranslation('todoComment');
  const { edit, copy, remove, report, block } = actions;
  const hasSafeActions = edit != null || copy != null || report != null;
  const hasDangerActions = remove != null || block != null;

  return (
    <VStack gap={12}>
      <HStack gap={12} align="start">
        <TodoCommentAuthorAvatar author={comment.author} size="md" />
        <VStack flex={1} className="min-w-0">
          <Text size="b3" weight="bold" numberOfLines={1}>
            {comment.author?.name ?? t('list.unknownUser')}
          </Text>
          <Text size="b4" color="muted" numberOfLines={2}>
            {comment.content}
          </Text>
        </VStack>
      </HStack>

      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        {edit != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={EditDuoIcon} />}
            label={edit.label}
            hasArrow={false}
            testID="todo-comment-edit"
            onPress={() => onChange(edit)}
          />
        )}
        {copy != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={DuplicateDuoIcon} />}
            label={copy.label}
            hasArrow={false}
            testID="todo-comment-copy"
            onPress={() => onChange(copy)}
          />
        )}
        {report != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={ReportDuoIcon} />}
            label={report.label}
            hasArrow={false}
            testID="todo-comment-report"
            onPress={() => onChange(report)}
          />
        )}
        {hasSafeActions && hasDangerActions && <SettingsListGroup.Separator />}
        {remove != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={TrashDuoIcon} tone="danger" />}
            label={remove.label}
            tone="danger"
            hasArrow={false}
            testID="todo-comment-delete"
            onPress={() => onChange(remove)}
          />
        )}
        {block != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={BlockedDuoIcon} tone="danger" />}
            label={block.label}
            tone="danger"
            hasArrow={false}
            testID="todo-comment-block"
            onPress={() => onChange(block)}
          />
        )}
      </SettingsListGroup>
    </VStack>
  );
}
