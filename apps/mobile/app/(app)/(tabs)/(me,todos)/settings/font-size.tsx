import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { useTranslation } from '@src/shared/i18n';
import type { FontScale } from '@src/shared/preferences/font-scale.preference';
import { useFontScaleSetting } from '@src/shared/preferences/use-font-scale-setting';
import { getTextMetrics, SettingsListGroup, SettingsScreenLayout } from '@src/shared/ui';
import { noop } from 'es-toolkit';
import { Stack } from 'expo-router';
import { RadioGroup } from 'heroui-native';
import type { ComponentProps } from 'react';
import { ScopedVariables } from 'uniwind';

export default function FontSizeSettingsScreen() {
  const { fontScale, changeFontScale } = useFontScaleSetting();
  const { t } = useTranslation('settings');

  return (
    <>
      <Stack.Screen options={{ title: t('titles.fontSize') }} />

      <SettingsScreenLayout>
        {/* 고르는 즉시 앱 전체 글꼴이 바뀌어 미리 보기도 고른 크기로 다시 그려진다 */}
        <SettingsListGroup label={t('fontSize.previewLabel')}>
          <TodoPreview />
        </SettingsListGroup>

        <SettingsListGroup>
          <RadioGroup value={fontScale} onValueChange={changeFontScale} className="gap-0">
            <FontScaleRadio value="xsmall" label={t('fontSize.xsmall')} />
            <SettingsListGroup.Separator />
            <FontScaleRadio value="small" label={t('fontSize.small')} />
            <SettingsListGroup.Separator />
            <FontScaleRadio value="medium" label={t('fontSize.medium')} />
            <SettingsListGroup.Separator />
            <FontScaleRadio value="large" label={t('fontSize.large')} />
            <SettingsListGroup.Separator />
            <FontScaleRadio value="xlarge" label={t('fontSize.xlarge')} />
          </RadioGroup>
        </SettingsListGroup>
      </SettingsScreenLayout>
    </>
  );
}

/** 할 일 화면의 줄을 그대로 그린다. 보기만 하므로 한 덩어리로 읽히고 눌리지 않는다 */
function TodoPreview() {
  const { t } = useTranslation('settings');

  return (
    <SettingsListGroup.Custom className="py-1">
      <TodoRow
        accessible
        pointerEvents="none"
        left={<TodoRow.Checkbox isSelected={false} onSelectedChange={noop} />}
        contents={
          <>
            <TodoRow.Label isCompleted={false}>{t('fontSize.previewTodo')}</TodoRow.Label>
            <TodoRow.ScheduleLine
              repeat={null}
              isRepeating={false}
              timeLabel={t('fontSize.previewTime')}
            />
          </>
        }
      />
    </SettingsListGroup.Custom>
  );
}

interface FontScaleRadioProps extends ComponentProps<typeof SettingsListGroup.Radio> {
  value: FontScale;
}

/** 지금 고른 크기와 상관없이 줄마다 그 크기로 적어 고르기 전에 견준다 */
function FontScaleRadio({ value, ...props }: FontScaleRadioProps) {
  const { fontSize, lineHeight } = getTextMetrics('b2', value);

  return (
    <ScopedVariables variables={{ '--text-b2': fontSize, '--text-b2--line-height': lineHeight }}>
      <SettingsListGroup.Radio value={value} {...props} />
    </ScopedVariables>
  );
}
