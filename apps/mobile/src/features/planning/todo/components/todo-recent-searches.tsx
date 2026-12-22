import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ClockIcon,
  CloseIcon,
  HStack,
  IconButton,
  ListRow,
  Result,
  SearchIllustration,
  Text,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { ScrollView } from 'react-native';

import { TODO_SEARCH_SCROLL_PROPS } from '../constants/todo-search.constants';
import { useTodoSearchHistory } from '../hooks/use-todo-search-history';

const TERM_ICON_SIZE = 18;
const REMOVE_ICON_SIZE = 16;

interface TodoRecentSearchesProps {
  onTermSelect: (term: string) => void;
}

/** 검색어를 넣기 전 화면. 무엇을 찾을 수 있는지 알려 주고 이 계정의 최근 검색어를 보인다 */
export function TodoRecentSearches({ onTermSelect }: TodoRecentSearchesProps) {
  const { t } = useTranslation('todoSearch');
  const { terms, removeTerm, clearTerms } = useTodoSearchHistory();

  if (terms.length === 0) {
    return (
      <ScrollView className="flex-1" {...TODO_SEARCH_SCROLL_PROPS}>
        <Result
          icon={<SearchIllustration />}
          title={t('guide.title')}
          description={t('guide.description')}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView className="flex-1" {...TODO_SEARCH_SCROLL_PROPS}>
      <VStack gap={12}>
        <Text size="b4" shade={6} lineBreakStrategyIOS="hangul-word">
          {t('guide.description')}
        </Text>

        <VStack>
          <HStack justify="between" align="center" gap={12}>
            <Text size="b4" weight="semibold" accessibilityRole="header" className="shrink">
              {t('recent.title')}
            </Text>
            <TextButton size="small" onPress={clearTerms}>
              {t('recent.removeAll')}
            </TextButton>
          </HStack>

          {terms.map((term) => (
            <TodoRecentSearches.Item
              key={term}
              term={term}
              onSelect={() => onTermSelect(term)}
              onRemove={() => removeTerm(term)}
            />
          ))}
        </VStack>
      </VStack>
    </ScrollView>
  );
}

interface TodoRecentSearchesItemProps {
  term: string;
  onSelect: () => void;
  onRemove: () => void;
}

TodoRecentSearches.Item = function Item({ term, onSelect, onRemove }: TodoRecentSearchesItemProps) {
  const { t } = useTranslation('todoSearch');
  const fontScaledSize = useFontScaledSize();

  // 줄 전체를 누르게 하면 스크린 리더가 한 덩어리로 읽어 안쪽 삭제 버튼에 닿지 못한다
  return (
    <HStack align="center">
      <Box flex={1}>
        <ListRow
          onPress={onSelect}
          left={
            <ClockIcon
              width={fontScaledSize(TERM_ICON_SIZE)}
              height={fontScaledSize(TERM_ICON_SIZE)}
              colorClassName="text-gray-5"
            />
          }
          contents={
            <Text size="b3" numberOfLines={1}>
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
            colorClassName="text-gray-5"
          />
        }
        onPress={onRemove}
      />
    </HStack>
  );
};
