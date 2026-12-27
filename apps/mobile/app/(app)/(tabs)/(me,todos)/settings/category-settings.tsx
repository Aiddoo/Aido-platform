import AddIcon from '@assets/toolbar-icons/add.png';
import { CategoryList } from '@src/features/planning/category/components/category-list';
import { useOpenCategoryCreate } from '@src/features/planning/category/hooks/use-open-category-create';
import { useTranslation } from '@src/shared/i18n';
import {
  QueryErrorBoundary,
  ReadableContent,
  SettingsListGroup,
  StyledSafeAreaView,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense } from 'react';

const ADD_ICON = process.env.EXPO_OS === 'ios' ? 'plus' : AddIcon;

export default function TodoCategorySettingsScreen() {
  const { t } = useTranslation('settings');
  const openCategoryCreate = useOpenCategoryCreate();

  // 목록이 스스로 스크롤해 `SettingsScreenLayout`(ScrollView) 대신 같은 여백의 고정 틀을 쓴다
  return (
    <StyledSafeAreaView className="flex-1 bg-background" edges={['left', 'right', 'bottom']}>
      {/* 추가는 목록이 길어도 늘 보이게 헤더 오른쪽 주요 동작으로 둔다 */}
      <Stack.Screen options={{ title: t('titles.categorySettings') }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={ADD_ICON}
          accessibilityLabel={t('categorySettings.add')}
          onPress={openCategoryCreate}
        >
          {t('categorySettings.add')}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <ReadableContent flex={1} gap={12} className="px-4 pt-5 pb-4">
        <SettingsListGroup label={t('categorySettings.listLabel')} className="shrink">
          <QueryErrorBoundary fallback={CategoryList.Error}>
            <Suspense fallback={<CategoryList.Loading />}>
              <CategoryList />
            </Suspense>
          </QueryErrorBoundary>
        </SettingsListGroup>
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
