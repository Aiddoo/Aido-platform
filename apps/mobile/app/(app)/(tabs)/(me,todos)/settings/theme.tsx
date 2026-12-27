import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import type { ThemeMode } from '@src/shared/preferences/theme-mode.preference';
import { useThemeModeSetting } from '@src/shared/preferences/use-theme-mode-setting';
import {
  AspectRatio,
  Box,
  HStack,
  ScallopedShape,
  SettingsListGroup,
  SettingsScreenLayout,
  Text,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { Stack } from 'expo-router';
import { Radio, RadioGroup, useRadioGroup } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { ScopedTheme } from 'uniwind';

/** 세로로 든 휴대폰 화면의 가로 ÷ 세로 */
const PICTURE_RATIO = 5 / 7;
const PICTURE_STAMP_SIZE_PT = 10;

export default function ThemeSettingsScreen() {
  const { mode, changeMode } = useThemeModeSetting();
  const { t } = useTranslation('settings');

  return (
    <>
      <Stack.Screen options={{ title: t('titles.theme') }} />

      <SettingsScreenLayout>
        <SettingsListGroup>
          <RadioGroup
            value={mode}
            onValueChange={changeMode}
            className="flex-row items-start gap-1 px-3 py-4"
          >
            <ThemeRadio value="system" label={t('theme.system')}>
              <ScreenPicture theme="light" />
              <Box className="absolute inset-y-0 right-0 w-1/2 overflow-hidden">
                <Box className="absolute inset-y-0 right-0 w-[200%]">
                  <ScreenPicture theme="dark" />
                </Box>
              </Box>
            </ThemeRadio>
            <ThemeRadio value="light" label={t('theme.light')}>
              <ScreenPicture theme="light" />
            </ThemeRadio>
            <ThemeRadio value="dark" label={t('theme.dark')}>
              <ScreenPicture theme="dark" />
            </ThemeRadio>
          </RadioGroup>
        </SettingsListGroup>
      </SettingsScreenLayout>
    </>
  );
}

interface ThemeRadioProps extends Omit<ComponentProps<typeof RadioGroup.Item>, 'children'> {
  value: ThemeMode;
  label: string;
  /** 그 모드로 그린 화면 그림 */
  children: ReactNode;
}

function ThemeRadio({ value, label, className, children, ...props }: ThemeRadioProps) {
  const isSelected = useRadioGroup().value === value;

  return (
    <RadioGroup.Item
      value={value}
      accessibilityLabel={label}
      className={cn(
        'flex-1 flex-col items-center justify-start gap-2 rounded-3xl py-1 active:opacity-70',
        className,
      )}
      {...props}
    >
      <Box
        className={cn(
          'w-full max-w-30 rounded-3xl border-2 border-transparent p-1',
          isSelected && 'border-accent',
        )}
      >
        <AspectRatio
          ratio={PICTURE_RATIO}
          className="overflow-hidden rounded-field border border-separator"
        >
          {children}
        </AspectRatio>
      </Box>
      <Radio />
      <Text size="b4" weight={isSelected ? 'bold' : 'semibold'} align="center">
        {label}
      </Text>
    </RadioGroup.Item>
  );
}

/** 할 일 화면을 줄인 그림. 지금 모드와 상관없이 받은 모드의 색으로 그린다 */
function ScreenPicture({ theme }: { theme: 'light' | 'dark' }) {
  return (
    <ScopedTheme theme={theme}>
      <VStack className="h-full bg-background">
        <Box className="h-1/6 bg-accent-hero" />
        <HStack align="center" justify="between" className="h-1/5 px-2">
          <PictureDay />
          <PictureDay />
          <PictureDay />
          <PictureDay className="bg-accent" />
          <PictureDay />
        </HStack>
        <VStack gap={12} className="px-2 pt-1">
          <PictureTodo />
          <PictureTodo />
        </VStack>
      </VStack>
    </ScopedTheme>
  );
}

function PictureDay({ className }: { className?: string }) {
  return <Box className={cn('size-2.5 rounded-full bg-track', className)} />;
}

function PictureTodo() {
  const lineColor = useResolvedColor('text-outline');

  return (
    <HStack gap={4} align="center">
      <ScallopedShape size={PICTURE_STAMP_SIZE_PT} lineColor={lineColor} />
      <VStack flex={1} gap={4}>
        <Box className="h-1 w-1/2 rounded-full bg-foreground" />
        <Box className="h-1 w-3/4 rounded-full bg-track" />
      </VStack>
    </HStack>
  );
}
