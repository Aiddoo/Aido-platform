import { CAN_USE_HEADER_SEARCH_BAR } from '@src/shared/constants/search-bar';
import { useOnOpenTransitionEnd } from '@src/shared/hooks/use-on-open-transition-end';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { Stack } from 'expo-router';
import { type RefObject, useRef } from 'react';
import type { SearchBarCommands } from 'react-native-screens';
import { match } from 'ts-pattern';

import { Box } from '../box/box';
import { SearchField } from '../search-field/search-field';
import { Spacing } from '../spacing/spacing';

const SEARCH_INPUT_KIND = CAN_USE_HEADER_SEARCH_BAR ? 'header-bar' : 'field';

interface ScreenSearchInputProps {
  /** 헤더 검색창은 글자를 스스로 갖는다. 화면이 글자를 바꿀 때는 `ref.setText`도 부른다 */
  value: string;
  onChange: (text: string) => void;
  onSubmit?: (text: string) => void;
  placeholder: string;
  ref?: RefObject<SearchBarCommands | null>;
}

/** 검색이 전부인 화면의 입력칸. 화면이 열리면 바로 쓸 수 있게 포커스한다 */
export function ScreenSearchInput(props: ScreenSearchInputProps) {
  return match(SEARCH_INPUT_KIND)
    .with('header-bar', () => <HeaderSearchBar {...props} />)
    .with('field', () => (
      <>
        <Spacing size={8} />

        <Box px={16}>
          <SearchField
            value={props.value}
            onChange={props.onChange}
            onSubmit={props.onSubmit}
            placeholder={props.placeholder}
            autoFocus
          />
        </Box>

        <Spacing size={8} />
      </>
    ))
    .exhaustive();
}

function HeaderSearchBar({ onChange, onSubmit, placeholder, ref }: ScreenSearchInputProps) {
  const ownRef = useRef<SearchBarCommands>(null);
  const searchBarRef = ref ?? ownRef;
  const textColor = useResolvedColor('text-gray-10');
  const iconColor = useResolvedColor('text-gray-8');
  const hintTextColor = useResolvedColor('text-gray-7 dark:text-gray-6');

  // 네이티브 검색창은 화면 전환이 끝나야 붙어 마운트 직후 ref는 비어 있다. autoFocus는 Android만 받는다
  useOnOpenTransitionEnd(() => searchBarRef.current?.focus());

  return (
    <>
      {/* 검색창이 있으면 헤더가 투명해져 목록이 그 뒤에 깔리고 가운데 안내가 밀린다 */}
      <Stack.Screen options={{ headerTransparent: false }} />
      <Stack.SearchBar
        ref={searchBarRef}
        placeholder={placeholder}
        // Android 검색창은 색을 주지 않으면 앱이 고른 모드가 아니라 기기 모드의 색으로 그린다
        {...(process.env.EXPO_OS === 'android' && {
          textColor,
          hintTextColor,
          headerIconColor: iconColor,
        })}
        // 헤더 밑에 입력칸이 늘 보이게 한다. automatic은 iOS 26에서 툴바·버튼으로 접힐 수 있다
        placement="stacked"
        autoFocus
        autoCapitalize="none"
        hideWhenScrolling={false}
        obscureBackground={false}
        // iOS 26 미만은 포커스하면 제목·뒤로 가기를 숨겨 자동 포커스된 화면에서 나갈 길이 사라진다
        hideNavigationBar={false}
        // Android 뒤로 가기가 검색창만 접지 않고 화면을 떠난다
        disableBackButtonOverride
        onChangeText={({ nativeEvent }) => onChange(nativeEvent.text)}
        onSearchButtonPress={({ nativeEvent }) => onSubmit?.(nativeEvent.text)}
        onCancelButtonPress={() => onChange('')}
      />
    </>
  );
}
