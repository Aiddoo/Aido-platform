import { TodoRecentSearches } from '@src/features/planning/todo/components/todo-recent-searches';
import { TodoSearchList } from '@src/features/planning/todo/components/todo-search-list';
import { findTodoSearchTerm } from '@src/features/planning/todo/domains/todo-search.model';
import { useTodoSearchHistory } from '@src/features/planning/todo/hooks/use-todo-search-history';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useSearchQuery } from '@src/shared/hooks/use-search-query';
import { useTranslation } from '@src/shared/i18n';
import {
  QueryErrorBoundary,
  ReadableContent,
  ScreenSearchInput,
  StyledSafeAreaView,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense, useRef } from 'react';
import type { SearchBarCommands } from 'react-native-screens';

export default function TodoSearchScreen() {
  const { t } = useTranslation('todoSearch');
  const searchBarRef = useRef<SearchBarCommands>(null);
  const { query, settledQuery, changeQuery, submitQuery } = useSearchQuery();
  const dismissKeyboard = useDismissKeyboard();
  const [_terms, { addTerm }] = useTodoSearchHistory();
  const term = findTodoSearchTerm(settledQuery);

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
      className="flex-1 bg-white"
      edges={['left', 'right']}
      testID="todo-search-screen"
    >
      <Stack.Screen options={{ title: t('title') }} />

      <ReadableContent flex={1}>
        <ScreenSearchInput
          ref={searchBarRef}
          value={query}
          onChange={changeQuery}
          onSubmit={searchAndRemember}
          placeholder={t('placeholder')}
        />

        {term == null ? (
          <TodoRecentSearches onTermSelect={selectRecentTerm} />
        ) : (
          <QueryErrorBoundary resetKeys={[term]} fallback={TodoSearchList.Error}>
            <Suspense fallback={<TodoSearchList.Loading />}>
              <TodoSearchList term={term} />
            </Suspense>
          </QueryErrorBoundary>
        )}
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
