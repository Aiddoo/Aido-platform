import { TodoRecentSearches } from '@src/features/planning/todo/components/todo-recent-searches';
import { TodoSearchList } from '@src/features/planning/todo/components/todo-search-list';
import { findTodoSearchTerm } from '@src/features/planning/todo/domains/todo-search.model';
import { useTodoSearchHistory } from '@src/features/planning/todo/hooks/use-todo-search-history';
import { CAN_USE_HEADER_SEARCH_BAR } from '@src/shared/constants/search-bar';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Input,
  QueryErrorBoundary,
  ReadableContent,
  Spacing,
  StyledSafeAreaView,
} from '@src/shared/ui';
import { debounce } from 'es-toolkit';
import { Stack } from 'expo-router';
import { type RefObject, Suspense, useEffect, useRef, useState } from 'react';
import type { SearchBarCommands } from 'react-native-screens';
import { match } from 'ts-pattern';

const SEARCH_DEBOUNCE_MS = 250;

// Android 헤더 검색창은 돋보기 버튼으로 접혀 있어, 검색이 전부인 이 화면에서는 늘 보이는 입력칸을 쓴다
const SEARCH_INPUT_KIND =
  process.env.EXPO_OS === 'ios' && CAN_USE_HEADER_SEARCH_BAR ? 'header-bar' : 'field';

export default function TodoSearchScreen() {
  const { t } = useTranslation('todoSearch');
  const searchBarRef = useRef<SearchBarCommands>(null);
  const [query, setQuery] = useState('');
  const [settledQuery, setSettledQuery] = useState('');
  const [setSettledQueryDebounced] = useState(() => debounce(setSettledQuery, SEARCH_DEBOUNCE_MS));
  const dismissKeyboard = useDismissKeyboard();
  const { addTerm } = useTodoSearchHistory();
  const term = findTodoSearchTerm(settledQuery);

  useEffect(() => () => setSettledQueryDebounced.cancel(), [setSettledQueryDebounced]);

  const searchNow = (text: string) => {
    setSettledQueryDebounced.cancel();
    setQuery(text);
    setSettledQuery(text);
  };

  const changeQuery = (text: string) => {
    if (findTodoSearchTerm(text) == null) {
      searchNow(text);
      return;
    }
    setQuery(text);
    setSettledQueryDebounced(text);
  };

  const submitQuery = (text: string) => {
    searchNow(text);
    const submittedTerm = findTodoSearchTerm(text);
    if (submittedTerm != null) {
      addTerm(submittedTerm);
    }
  };

  const selectRecentTerm = (recentTerm: string) => {
    searchBarRef.current?.setText(recentTerm);
    submitQuery(recentTerm);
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
        {match(SEARCH_INPUT_KIND)
          .with('header-bar', () => (
            <TodoSearchBar ref={searchBarRef} onChange={changeQuery} onSubmit={submitQuery} />
          ))
          .with('field', () => (
            <>
              <Spacing size={8} />

              <Box px={16}>
                <TodoSearchField value={query} onChange={changeQuery} onSubmit={submitQuery} />
              </Box>

              <Spacing size={8} />
            </>
          ))
          .exhaustive()}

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

interface TodoSearchBarProps {
  ref: RefObject<SearchBarCommands | null>;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
}

function TodoSearchBar({ ref, onChange, onSubmit }: TodoSearchBarProps) {
  const { t } = useTranslation('todoSearch');

  return (
    <Stack.SearchBar
      ref={ref}
      placeholder={t('placeholder')}
      autoCapitalize="none"
      hideWhenScrolling={false}
      obscureBackground={false}
      onChangeText={({ nativeEvent }) => onChange(nativeEvent.text)}
      onSearchButtonPress={({ nativeEvent }) => onSubmit(nativeEvent.text)}
      onCancelButtonPress={() => onChange('')}
    />
  );
}

interface TodoSearchFieldProps {
  value: string;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
}

function TodoSearchField({ value, onChange, onSubmit }: TodoSearchFieldProps) {
  const { t } = useTranslation('todoSearch');

  // 탭은 앱을 켤 때 모두 그려져 자동 포커스를 주면 할 일 탭에서 키보드가 열린다
  return (
    <Input
      value={value}
      onChange={onChange}
      onSubmitEditing={() => onSubmit(value)}
      placeholder={t('placeholder')}
      size="medium"
      renderErrorMessage={false}
      autoCapitalize="none"
      returnKeyType="search"
      clearButtonMode="while-editing"
      accessibilityRole="search"
      testID="todo-search-field"
    />
  );
}
