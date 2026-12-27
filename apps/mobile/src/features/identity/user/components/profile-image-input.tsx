import type { ProfileIconKey } from '@aido/api/vocabulary';
import { PROFILE_ICONS } from '@src/shared/constants/profile-icons';
import { useTranslation } from '@src/shared/i18n';
import { Avatar, Grid, Text, VStack } from '@src/shared/ui';
import { RadioGroup } from 'heroui-native';
import type { ComponentProps } from 'react';

interface ProfileImageInputProps extends Omit<
  ComponentProps<typeof RadioGroup>,
  'children' | 'value' | 'onValueChange'
> {
  /** 고양이 키가 아닌 값(올린 사진 주소 등)이면 아무것도 선택되지 않는다 */
  value: string | null;
  onValueChange: (value: ProfileIconKey) => void;
}

/** 프로필에 쓸 고양이 고르기. 아홉 마리 모두 무료다 */
export function ProfileImageInput({ value, onValueChange, ...props }: ProfileImageInputProps) {
  return (
    <RadioGroup
      value={value ?? 'default'}
      onValueChange={(next) => {
        const icon = PROFILE_ICONS.find(({ key }) => key === next);
        if (icon != null) {
          onValueChange(icon.key);
        }
      }}
      {...props}
    >
      <Grid columns={3}>
        {PROFILE_ICONS.map((icon) => (
          <Grid.Item key={icon.key} className="items-center p-2">
            <CatRadio icon={icon} />
          </Grid.Item>
        ))}
      </Grid>
    </RadioGroup>
  );
}

function CatRadio({ icon }: { icon: (typeof PROFILE_ICONS)[number] }) {
  const { t } = useTranslation('appIcon');
  const label = t(icon.labelKey);

  return (
    <RadioGroup.Item
      value={icon.key}
      className="overflow-visible rounded-3xl active:opacity-70"
      accessibilityLabel={label}
    >
      {({ isSelected }) => (
        <VStack align="center" gap={8} className="overflow-visible p-2">
          <Avatar isSelected={isSelected} alt={label} className="size-20 rounded-3xl">
            <Avatar.Image source={icon.preview} />
          </Avatar>
          <Text
            size="b4"
            weight={isSelected ? 'semibold' : 'medium'}
            color={isSelected ? 'default' : 'muted'}
            align="center"
          >
            {label}
          </Text>
        </VStack>
      )}
    </RadioGroup.Item>
  );
}
