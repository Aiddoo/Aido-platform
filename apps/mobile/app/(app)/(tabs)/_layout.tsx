import { useHaptics } from '@src/bootstrap/providers/di-context';
import { CAN_USE_HEADER_SEARCH_BAR } from '@src/shared/constants/search-bar';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { NATIVE_TAB_ICON_SOURCES } from '@src/shared/ui';
import { NativeTabs } from 'expo-router/native-tabs';
import { useResolveClassNames } from 'uniwind';

// 탭을 정하지 않은 링크(예: 탭 위 할 일 화면)는 할 일 탭 위에 연다
// 탭 그룹 이름은 탭의 영어 이름(To-dos·Memos·Me·Search)이다. 탭이 정해지지 않은 콜드 링크는 Expo Router가 글자 순 첫 그룹에 열어, 탭마다 함께 쓰는 화면(`(me,memos,search,todos)`)은 마이 탭 `(me)`에 열린다. 켜진 앱 링크와 탭 위 화면에서 떠나는 이동은 `toSelectedTabPath`가 보던 탭을 적는다
export const unstable_settings = {
  anchor: '(todos)',
};

export default function TabsLayout() {
  const { isDesktop } = useAppWindow();
  const haptics = useHaptics();
  const activeColor = useResolvedColor('text-main');
  const backgroundStyle = useResolveClassNames('bg-white');
  const inactiveColor = useResolvedColor('text-gray-6');
  const { t } = useTranslation();

  const handleTabPress = ({ data }: { data: { isPrevented: boolean } }) => {
    if (!data.isPrevented) {
      haptics.selection();
    }
  };

  return (
    <NativeTabs
      tintColor={activeColor}
      iconColor={{ default: inactiveColor, selected: activeColor }}
      backgroundColor={backgroundStyle.backgroundColor}
      minimizeBehavior="never"
      // Mac은 한 열을 유지하므로 시스템 사이드바가 열리며 본문이 밀리지 않게 한다.
      sidebarAdaptable={!isDesktop}
      // Android는 탭이 넷이면 고르지 않은 탭의 이름을 감춘다
      labelVisibilityMode="labeled"
    >
      <NativeTabs.Trigger name="(todos)" listeners={{ tabPress: handleTabPress }}>
        <NativeTabs.Trigger.Label>{t('tabs.todo')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_TAB_ICON_SOURCES.todo} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(memos)" listeners={{ tabPress: handleTabPress }}>
        <NativeTabs.Trigger.Label>{t('tabs.memo')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_TAB_ICON_SOURCES.memo} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(me)" listeners={{ tabPress: handleTabPress }}>
        <NativeTabs.Trigger.Label>{t('tabs.mypage')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_TAB_ICON_SOURCES.mypage} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(search)"
        role="search"
        disableAutomaticSearchActivation={!CAN_USE_HEADER_SEARCH_BAR}
        listeners={{ tabPress: handleTabPress }}
      >
        <NativeTabs.Trigger.Label>{t('tabs.search')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={NATIVE_TAB_ICON_SOURCES.search} renderingMode="template" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
