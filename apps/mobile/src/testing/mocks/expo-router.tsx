import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import type { ReactNode, Ref } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { SearchBarCommands } from 'react-native-screens';

export const router = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  navigate: jest.fn(),
  setParams: jest.fn(),
  canGoBack: jest.fn(),
  dismiss: jest.fn(),
  dismissAll: jest.fn(),
  canDismiss: jest.fn(),
  dismissTo: jest.fn(),
};
export const useLocalSearchParams = jest.fn();
export const useGlobalSearchParams = jest.fn();
/** 화면이 하나뿐이라 focus route의 params는 그 화면의 `useLocalSearchParams` 값이다 */
export const useRootNavigationState = jest.fn();
export const useIsFocused = jest.fn();
export const usePathname = jest.fn();
export const useSegments = jest.fn();
export const useFocusEffect = jest.fn();
/** 화면이 마운트된 채 focus만 잃는 경우(탭 바꾸기·위에 쌓기)는 테스트가 바꾼 navigation을 돌려준다 */
export const useNavigation = jest.fn();
/** 네이티브 내비게이터가 없어 막을 제거 동작이 오지 않는다. 막기를 푸는 함수만 돌려준다 */
export const usePreventRemove = jest.fn();
/** 루트 레이아웃이 묶는 내비게이션 컨테이너. 테스트가 루트 상태를 정한다 */
export const useNavigationContainerRef = jest.fn();

/** 화면이 하나뿐이고 focus돼 있어 그 화면의 이동은 focus route에 쓰는 `router`와 같다 */
function createNavigation() {
  return {
    isFocused: () => true,
    getParent: () => undefined,
    addListener: () => () => undefined,
    canGoBack: () => router.canGoBack(),
    goBack: () => router.back(),
    setParams: (params: object) => router.setParams(params),
  };
}

function useRunFocusEffect(effect: () => void | (() => void)) {
  useEffect(effect, [effect]);
}

/**
 * clearMocks는 호출 기록만, restoreMocks는 spy만 되돌려 mockReturnValue가 다음 테스트로 샌다.
 * jest.setup의 beforeEach가 불러 테스트마다 기본값에서 시작하게 한다.
 */
export function resetExpoRouterMock() {
  for (const method of Object.values(router)) {
    method.mockReset();
  }
  router.canGoBack.mockReturnValue(true);
  router.canDismiss.mockReturnValue(false);
  useLocalSearchParams.mockReset().mockImplementation(() => ({}));
  useGlobalSearchParams.mockReset().mockImplementation(() => ({}));
  useRootNavigationState.mockReset().mockImplementation(() => ({
    index: 0,
    routes: [{ key: 'screen', name: 'screen', params: useLocalSearchParams() }],
  }));
  useIsFocused.mockReset().mockReturnValue(true);
  usePathname.mockReset().mockReturnValue('/');
  useSegments.mockReset().mockReturnValue([]);
  useFocusEffect.mockReset().mockImplementation(useRunFocusEffect);
  // 실제 화면의 navigation처럼 렌더마다 같은 객체다
  useNavigation.mockReset().mockReturnValue(createNavigation());
  usePreventRemove.mockReset().mockReturnValue(() => undefined);
  useNavigationContainerRef.mockReset().mockReturnValue({
    isReady: () => false,
    getRootState: () => ({ routes: [] }),
  });
}

resetExpoRouterMock();

// 네이티브 헤더는 Jest에서 그려지지 않는다. 눌러 볼 수 있게 접근성 이름이 있는 버튼으로 바꾼다
function Toolbar({ children }: { children: ReactNode }) {
  return children;
}

Toolbar.Button = function ToolbarButton({
  hidden,
  disabled,
  accessibilityLabel,
  onPress,
}: {
  hidden?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  onPress?: () => void;
}) {
  return hidden ? null : (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
    />
  );
};

Toolbar.Menu = function ToolbarMenu({
  hidden,
  accessibilityLabel,
  children,
}: {
  hidden?: boolean;
  accessibilityLabel?: string;
  children: ReactNode;
}) {
  return hidden ? null : (
    <View accessibilityRole="menu" accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
};

Toolbar.MenuAction = function ToolbarMenuAction({
  children,
  onPress,
}: {
  children: ReactNode;
  onPress?: () => void;
}) {
  return process.env.EXPO_OS === 'ios' ? (
    <Pressable accessibilityRole="menuitem" onPress={onPress}>
      <Text>{children}</Text>
    </Pressable>
  ) : null;
};

Toolbar.View = function ToolbarView({
  hidden,
  children,
}: {
  hidden?: boolean;
  children: ReactNode;
}) {
  return hidden ? null : children;
};

interface LinkPressEvent {
  defaultPrevented: boolean;
  preventDefault: () => void;
}

/**
 * 실제 Link(asChild)처럼 행의 onPress → Link의 onPress 순서로 부르고, 막지 않았으면 router.navigate로 간다.
 * 미리보기·메뉴는 실제처럼 iOS에서만 그린다. 미리보기는 붙었는지만 보이게 testID로, 메뉴는 눌러 볼 수 있게
 * 메뉴 항목 버튼으로 바꾼다
 */
export function Link({
  href,
  onPress,
  children,
}: {
  href: unknown;
  onPress?: (event: LinkPressEvent) => void;
  children: ReactNode;
}) {
  return Children.map(children, (child) => {
    if (!isValidElement<{ children?: ReactNode }>(child) || child.type !== Link.Trigger) {
      return child;
    }
    const trigger = child.props.children;
    if (!isValidElement<{ onPress?: () => void }>(trigger)) {
      return trigger;
    }
    return cloneElement(trigger, {
      onPress: () => {
        trigger.props.onPress?.();
        const event: LinkPressEvent = {
          defaultPrevented: false,
          preventDefault: () => {
            event.defaultPrevented = true;
          },
        };
        onPress?.(event);
        if (!event.defaultPrevented) {
          router.navigate(href);
        }
      },
    });
  });
}

Link.Trigger = function LinkTrigger({ children }: { children: ReactNode }) {
  return children;
};

Link.Preview = function LinkPreview() {
  return process.env.EXPO_OS === 'ios' ? <View testID="link-preview" /> : null;
};

Link.Menu = function LinkMenu({ children }: { children: ReactNode }) {
  return process.env.EXPO_OS === 'ios' ? <View accessibilityRole="menu">{children}</View> : null;
};

Link.MenuAction = function LinkMenuAction({
  children,
  onPress,
}: {
  children: ReactNode;
  onPress?: () => void;
}) {
  return process.env.EXPO_OS === 'ios' ? (
    <Pressable accessibilityRole="menuitem" onPress={onPress}>
      <Text>{children}</Text>
    </Pressable>
  ) : null;
};

function StackScreen({ options }: { options?: { title?: string; headerTitle?: () => ReactNode } }) {
  return options?.headerTitle?.() ?? <Text>{options?.title}</Text>;
}

interface SearchBarTextEvent {
  nativeEvent: { text: string };
}

/** 네이티브 헤더 검색창 대신 같은 이벤트 모양(`nativeEvent.text`)을 내는 검색 입력칸을 그린다. 네이티브처럼 `setText`는 이벤트를 내지 않는다 */
function StackSearchBar({
  ref,
  placeholder,
  onChangeText,
  onSearchButtonPress,
}: {
  ref?: Ref<Pick<SearchBarCommands, 'focus' | 'setText'>>;
  placeholder?: string;
  onChangeText?: (event: SearchBarTextEvent) => void;
  onSearchButtonPress?: (event: SearchBarTextEvent) => void;
}) {
  const [value, setValue] = useState('');
  useImperativeHandle(ref, () => ({ focus: () => undefined, setText: setValue }), []);

  return (
    <TextInput
      accessibilityRole="search"
      placeholder={placeholder}
      value={value}
      onChangeText={(text) => {
        setValue(text);
        onChangeText?.({ nativeEvent: { text } });
      }}
      onSubmitEditing={() => onSearchButtonPress?.({ nativeEvent: { text: value } })}
    />
  );
}

export const Stack = { Toolbar, Screen: StackScreen, SearchBar: StackSearchBar };

export function useRouter() {
  return router;
}

// 어디로 보냈는지 테스트가 호출 기록(props의 href)으로 읽는다
export const Redirect = jest.fn(() => null);

// ThemeProvider는 내비게이션 컨텍스트에 테마만 전한다. 테스트는 배경색이 정해지는지만 읽는다
export const DarkTheme = { colors: { background: 'black' } };
export const DefaultTheme = { colors: { background: 'white' } };
export function ThemeProvider({ children }: { children: ReactNode }) {
  return children;
}
