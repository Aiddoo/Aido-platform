import { ProfileImageInput } from '@src/features/identity/user/components/profile-image-input';
import { UserMascot } from '@src/features/identity/user/components/user-mascot';
import { useUpdateProfileMutationOptions } from '@src/features/identity/user/queries/user.mutations';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useTranslation } from '@src/shared/i18n';
import {
  ActionBar,
  Box,
  Button,
  ButtonGroup,
  QueryErrorBoundary,
  QueryErrorFallback,
  ReadableContent,
  StyledSafeAreaView,
  VStack,
} from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { Stack, useNavigation } from 'expo-router';
import { Suspense, useState } from 'react';
import { ScrollView } from 'react-native';

export default function ProfileImageScreen() {
  const { t } = useTranslation('settings');

  return (
    <>
      <Stack.Screen options={{ title: t('titles.profileImage') }} />

      <Box className="flex-1 bg-background">
        <QueryErrorBoundary fallback={QueryErrorFallback}>
          {/* 내 정보는 마이페이지에서 이미 불러와 캐시에서 바로 읽혀 따로 보여 줄 로딩이 없다 */}
          <Suspense fallback={<Box className="flex-1" />}>
            <ProfileImage />
          </Suspense>
        </QueryErrorBoundary>
      </Box>
    </>
  );
}

function ProfileImage() {
  const { t } = useTranslation(['user', 'common']);
  const navigation = useNavigation();
  const goBack = useGoBack({ fallbackHref: '/settings/profile' });
  const { data: user } = useSuspenseQuery(useGetMeQueryOptions());
  const updateProfile = useMutation(useUpdateProfileMutationOptions());
  // 고르기 전에는 저장된 사진을 보여 준다. 서버 값을 state로 복사하지 않고, 지우기는 따로 저장한다
  const [chosenCat, setChosenCat] = useState<string | null>(null);
  const selectedImage = chosenCat ?? user.profileImage;

  const handleSave = (profileImage: string | null) => {
    if (profileImage === user.profileImage) {
      goBack();
      return;
    }
    updateProfile.mutate(
      { profileImage },
      {
        onSuccess: () => {
          // 저장하는 동안 이미 떠났다면 지금 화면이 이전 화면이므로 또 뒤로 가지 않는다
          if (navigation.isFocused()) {
            goBack();
          }
        },
      },
    );
  };

  return (
    <>
      <ScrollView className="flex-1" contentContainerClassName="px-4 pt-5 pb-8">
        <StyledSafeAreaView edges={['left', 'right']}>
          <ReadableContent gap={20}>
            <VStack align="center">
              <UserMascot alt={t('profile.selectedImageAlt')} profileImage={selectedImage} />
            </VStack>

            <ProfileImageInput
              value={selectedImage}
              onValueChange={setChosenCat}
              isDisabled={updateProfile.isPending}
            />
          </ReadableContent>
        </StyledSafeAreaView>
      </ScrollView>

      <ActionBar>
        <ButtonGroup
          primary={
            <Button onPress={() => handleSave(selectedImage)} isLoading={updateProfile.isPending}>
              {t('common:actions.save')}
            </Button>
          }
          secondary={
            <Button
              variant="tertiary"
              onPress={() => handleSave(null)}
              isDisabled={updateProfile.isPending}
            >
              {t('profile.clearImage')}
            </Button>
          }
        />
      </ActionBar>
    </>
  );
}
