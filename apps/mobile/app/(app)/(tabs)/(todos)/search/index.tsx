import { TODO_SEARCH_LIMITS, TODO_SEARCH_SORTS, type TodoSearchSort } from '@aido/api/vocabulary';
import { TodoRecentSearches } from '@src/features/planning/todo/components/todo-recent-searches';
import { TodoSearchList } from '@src/features/planning/todo/components/todo-search-list';
import {
  findTodoSearchTerm,
  isTodoSearchTextFull,
  limitTodoSearchText,
} from '@src/features/planning/todo/domains/todo-search.model';
import { useCancelOutdatedTodoSearches } from '@src/features/planning/todo/hooks/use-cancel-outdated-todo-searches';
import { useTodoSearchHistory } from '@src/features/planning/todo/hooks/use-todo-search-history';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSearchQuery } from '@src/shared/hooks/use-search-query';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  MenuContent,
  QueryErrorBoundary,
  ReadableContent,
  ScreenSearchInput,
  StyledSafeAreaView,
  Text,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Menu, PressableFeedback } from 'heroui-native';
import { Suspense, useRef, useState } from 'react';
import type { SearchBarCommands } from 'react-native-screens';
import { match } from 'ts-pattern';

export default function TodoSearchScreen() {
  const { t } = useTranslation('todoSearch');
  const searchBarRef = useRef<SearchBarCommands>(null);
  const { query, settledQuery, changeQuery, submitQuery } = useSearchQuery();
  const [sort, setSort] = useState<TodoSearchSort>('LATEST');
  const dismissKeyboard = useDismissKeyboard();
  const [_terms, { addTerm }] = useTodoSearchHistory();
  const term = findTodoSearchTerm(settledQuery);
  useCancelOutdatedTodoSearches({ term, sort });

  const changeText = (text: string) => {
    const limitedText = limitTodoSearchText(text);
    if (limitedText !== text) {
      // 헤더 검색창은 글자를 스스로 가져 넘은 글자를 따로 지운다
      searchBarRef.current?.setText(limitedText);
    }
    changeQuery(limitedText);
  };

  const searchAndRemember = (text: string) => {
    submitQuery(text);
    const submittedTerm = findTodoSearchTerm(text);
    if (submittedTerm != null) {
      addTerm(submittedTerm);
    }
  };

  const selectRecentTerm = (recentTerm: string) => {
    searchBarRef.current?.setText(recentTerm);
    searchAndRemember(recentTerm);
    dismissKeyboard();
  };

  return (
    <StyledSafeAreaView
      className="flex-1 bg-background"
      edges={['left', 'right']}
      testID="todo-search-screen"
    >
      <Stack.Screen options={{ title: t('title') }} />

      <ReadableContent flex={1}>
        <ScreenSearchInput
          ref={searchBarRef}
          value={query}
          onChange={changeText}
          onSubmit={searchAndRemember}
          placeholder={t('placeholder')}
        />

        {isTodoSearchTextFull(query) && (
          <Text size="b4" color="muted" accessibilityLiveRegion="polite" className="px-4 py-2">
            {t('termLimit', { limit: TODO_SEARCH_LIMITS.TERM_MAX_LENGTH })}
          </Text>
        )}

        {term == null ? (
          <TodoRecentSearches onTermSelect={selectRecentTerm} />
        ) : (
          <>
            <Box className="items-end px-4">
              <TodoSearchSortInput value={sort} onChange={setSort} />
            </Box>

            <QueryErrorBoundary resetKeys={[term, sort]} fallback={TodoSearchList.Error}>
              <Suspense fallback={<TodoSearchList.Loading />}>
                <TodoSearchList term={term} sort={sort} />
              </Suspense>
            </QueryErrorBoundary>
          </>
        )}
      </ReadableContent>
    </StyledSafeAreaView>
  );
}

const SORT_MENU_WIDTH = 208;
const SORT_ARROW_SIZE = 13;

interface TodoSearchSortInputProps {
  value: TodoSearchSort;
  onChange: (sort: TodoSearchSort) => void;
}

function TodoSearchSortInput({ value, onChange }: TodoSearchSortInputProps) {
  const { t } = useTranslation('todoSearch');
  const fontScaledSize = useFontScaledSize();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const label = match(value)
    .with('LATEST', () => t('sort.latest'))
    .with('SCHEDULED_DATE', () => t('sort.scheduledDate'))
    .exhaustive();

  return (
    <Menu isOpen={isMenuOpen} onOpenChange={setIsMenuOpen}>
      <Menu.Trigger asChild>
        <PressableFeedback
          className="min-h-11 flex-row items-center gap-1 ps-3"
          accessibilityRole="button"
          accessibilityLabel={t('sort.label', { value: label })}
          accessibilityState={{ expanded: isMenuOpen }}
        >
          <Text size="b4" color="muted">
            {label}
          </Text>
          <Box className="rotate-90">
            <ArrowRightIcon
              width={fontScaledSize(SORT_ARROW_SIZE)}
              height={fontScaledSize(SORT_ARROW_SIZE)}
              colorClassName="text-muted"
            />
          </Box>
        </PressableFeedback>
      </Menu.Trigger>
      <MenuContent width={SORT_MENU_WIDTH}>
        <Menu.Group
          selectionMode="single"
          selectedKeys={new Set([value])}
          onSelectionChange={(selectedKeys) => {
            const next = TODO_SEARCH_SORTS.find((candidate) => selectedKeys.has(candidate));
            if (next != null) {
              onChange(next);
            }
          }}
          shouldCloseOnSelect
        >
          <Menu.Item id="LATEST">
            <Menu.ItemIndicator />
            <Menu.ItemTitle>{t('sort.latest')}</Menu.ItemTitle>
          </Menu.Item>
          <Menu.Item id="SCHEDULED_DATE">
            <Menu.ItemIndicator />
            <Menu.ItemTitle>{t('sort.scheduledDate')}</Menu.ItemTitle>
          </Menu.Item>
        </Menu.Group>
      </MenuContent>
    </Menu>
  );
}
