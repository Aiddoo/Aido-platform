import { TODO_SEARCH_LIMITS } from '@aido/api/vocabulary';
import { TodoRecentSearches } from '@src/features/planning/todo/components/todo-recent-searches';
import { TodoSearchList } from '@src/features/planning/todo/components/todo-search-list';
import {
  findTodoSearchTerm,
  isTodoSearchTextFull,
  limitTodoSearchText,
} from '@src/features/planning/todo/domains/todo-search.model';
import { useCancelOutdatedTodoSearches } from '@src/features/planning/todo/hooks/use-cancel-outdated-todo-searches';
import { useTodoSearchHistory } from '@src/features/planning/todo/hooks/use-todo-search-history';
import { useTodoSearchSort } from '@src/features/planning/todo/hooks/use-todo-search-params';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useSearchQuery } from '@src/shared/hooks/use-search-query';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  QueryErrorBoundary,
  ReadableContent,
  ScreenSearchInput,
  SortMenu,
  StyledSafeAreaView,
  Text,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense, useRef } from 'react';
import type { SearchBarCommands } from 'react-native-screens';

export default function TodoSearchScreen() {
  const { t } = useTranslation('todoSearch');
  const searchBarRef = useRef<SearchBarCommands>(null);
  const { query, settledQuery, changeQuery, submitQuery } = useSearchQuery();
  const [sort, setSort] = useTodoSearchSort();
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
          <TodoRecentSearches onTermPress={selectRecentTerm} />
        ) : (
          <>
            <Box className="items-end px-4">
              <SortMenu
                value={sort}
                onChange={setSort}
                options={[
                  { value: 'LATEST', label: t('sort.latest') },
                  { value: 'SCHEDULED_DATE', label: t('sort.scheduledDate') },
                ]}
                getAccessibilityLabel={(label) => t('sort.label', { value: label })}
              />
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
