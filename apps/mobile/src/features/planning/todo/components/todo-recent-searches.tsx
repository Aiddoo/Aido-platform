import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ClockIcon,
  CloseIcon,
  HStack,
  IconButton,
  ListRow,
  Result,
  Text,
  TextButton,
  VStack,
  useAppToast,
  useConfirmBottomSheet,
  SearchIllustration,
} from '@src/shared/ui';
import { ScrollView } from 'react-native';

import {
  TODO_SEARCH_CONTENT_STYLE,
  TODO_SEARCH_EMPTY_CONTENT_STYLE,
  TODO_SEARCH_SCROLL_PROPS,
} from '../constants/todo-search.constants';
import { useTodoSearchHistory } from '../hooks/use-todo-search-history';

const TERM_ICON_SIZE = 18;
const REMOVE_ICON_SIZE = 16;

interface TodoRecentSearchesProps {
  onTermPress: (term: string) => void;
}

/** 검색어를 넣기 전 화면. 무엇을 찾을 수 있는지 알려 주고 이 계정의 최근 검색어를 보인다 */
export function TodoRecentSearches({ onTermPress }: TodoRecentSearchesProps) {
  const { t } = useTranslation(['todoSearch', 'common']);
  const [terms, { removeTerm, restoreTerm }] = useTodoSearchHistory();
  const toast = useAppToast();

  const removeWithUndo = (term: string) => {
    const index = terms.indexOf(term);
    removeTerm(term);
    toast.success(t('todoSearch:recent.removed'), {
      action: { label: t('common:actions.undo'), onPress: () => restoreTerm({ term, index }) },
    });
  };

  if (terms.length === 0) {
    return (
      <ScrollView
        className="flex-1"
        {...TODO_SEARCH_SCROLL_PROPS}
        contentContainerStyle={TODO_SEARCH_EMPTY_CONTENT_STYLE}
      >
        <Result
          icon={<SearchIllustration size="block" />}
          placement="inline"
          title={t('todoSearch:guide.title')}
          description={t('todoSearch:guide.description')}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView
      className="flex-1"
      {...TODO_SEARCH_SCROLL_PROPS}
      contentContainerStyle={TODO_SEARCH_CONTENT_STYLE}
    >
      <VStack>
        <HStack justify="between" align="center" gap={12} className="min-h-11">
          <Text size="b4" weight="bold" color="muted" accessibilityRole="header" className="shrink">
            {t('todoSearch:recent.title')}
          </Text>
          {/* 하나뿐이면 그 줄의 지우기와 같은 일이라 두지 않는다 */}
          {terms.length > 1 && <TodoRecentSearches.RemoveAll />}
        </HStack>

        {terms.map((term) => (
          <TodoRecentSearches.Item
            key={term}
            term={term}
            onPress={() => onTermPress(term)}
            onRemove={() => removeWithUndo(term)}
          />
        ))}
      </VStack>
    </ScrollView>
  );
}

function TodoRecentSearchesRemoveAll() {
  const { t } = useTranslation(['todoSearch', 'common']);
  const confirmBottomSheet = useConfirmBottomSheet();
  const [_terms, { clearTerms }] = useTodoSearchHistory();

  const handleRemoveAll = async () => {
    const isConfirmed = await confirmBottomSheet.openAsync({
      title: t('todoSearch:recent.removeAllTitle'),
      confirmLabel: t('common:actions.delete'),
      confirmVariant: 'danger',
      cancelLabel: t('common:actions.cancel'),
    });
    if (isConfirmed) {
      clearTerms();
    }
  };

  return (
    <TextButton size="sm" onPress={useSingleTap(handleRemoveAll)}>
      {t('todoSearch:recent.removeAll')}
    </TextButton>
  );
}
TodoRecentSearches.RemoveAll = TodoRecentSearchesRemoveAll;

interface TodoRecentSearchesItemProps {
  term: string;
  onPress: () => void;
  onRemove: () => void;
}

function TodoRecentSearchesItem({ term, onPress, onRemove }: TodoRecentSearchesItemProps) {
  const { t } = useTranslation('todoSearch');
  const fontScaledSize = useFontScaledSize();

  // 줄 전체를 누르게 하면 스크린 리더가 한 덩어리로 읽어 안쪽 삭제 버튼에 닿지 못한다
  return (
    <HStack align="center">
      <Box flex={1}>
        <ListRow
          onPress={onPress}
          left={
            <ClockIcon
              width={fontScaledSize(TERM_ICON_SIZE)}
              height={fontScaledSize(TERM_ICON_SIZE)}
              colorClassName="text-foreground"
            />
          }
          contents={
            <Text size="b2" weight="semibold" numberOfLines={1}>
              {term}
            </Text>
          }
        />
      </Box>
      <IconButton
        accessibilityLabel={t('recent.remove', { term })}
        icon={
          <CloseIcon
            width={fontScaledSize(REMOVE_ICON_SIZE)}
            height={fontScaledSize(REMOVE_ICON_SIZE)}
            colorClassName="text-muted"
          />
        }
        onPress={onRemove}
        // 눌리는 44칸의 빈 오른쪽을 밀어 아이콘을 "모두 삭제" 글자 끝에 맞춘다
        className="-mr-3.5"
      />
    </HStack>
  );
}
TodoRecentSearches.Item = TodoRecentSearchesItem;
