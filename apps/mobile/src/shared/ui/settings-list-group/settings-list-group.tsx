import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { cn } from '@src/shared/utils/cn';
import { compact, range } from 'es-toolkit';
import {
  ControlField,
  ListGroup,
  Radio,
  RadioGroup,
  Separator as HeroSeparator,
  Skeleton,
  Switch,
  useRadioGroup,
  useThemeColor,
} from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import type { ScrollView } from 'react-native';

import { Box } from '../box/box';
import { HStack } from '../h-stack/h-stack';
import { type DuotoneIcon } from '../icon/create-styled-icon';
import { ArrowRightIcon } from '../icon/icons';
import { type QueryErrorFallbackProps } from '../query-error-boundary/query-error-boundary';
import { QueryErrorFallback } from '../query-error-boundary/query-error-fallback';
import { ReadableContent } from '../readable-content/readable-content';
import { Result } from '../result/result';
import { SafeAreaScrollView } from '../safe-area-scroll-view/safe-area-scroll-view';
import { Text } from '../text/text';
import { TextSkeleton } from '../text/text-skeleton';
import { type TextProps } from '../text/text.types';
import { VStack } from '../v-stack/v-stack';

export interface SettingsListGroupProps extends ComponentProps<typeof ListGroup> {
  label?: string;
}

export function SettingsListGroup({
  label,
  className,
  children,
  ...props
}: SettingsListGroupProps) {
  return (
    <ListGroup
      variant="transparent"
      className={cn('rounded-3xl bg-surface py-1.5', className)}
      {...props}
    >
      {label != null && <SettingsListGroupLabel label={label} />}
      {children}
    </ListGroup>
  );
}

function SettingsListGroupLabel({ label }: { label: string }) {
  return (
    <Text
      size="b4"
      weight="bold"
      color="muted"
      accessibilityRole="header"
      className="px-4 pt-2.5 pb-0.5"
    >
      {label}
    </Text>
  );
}

const ARROW_ICON_SIZE = 18;

type SettingsListGroupTone = 'default' | 'danger';

interface SettingsListGroupItemBaseProps extends Omit<
  ComponentProps<typeof ListGroup.Item>,
  'children' | 'disabled'
> {
  label: string;
  description?: string;
  icon?: ReactNode;
  /** 지우거나 막는 행만 danger다 */
  tone?: SettingsListGroupTone;
  isSelected?: boolean;
  isDisabled?: boolean;
}

/** `right`는 값과 화살표 자리를 통째로 바꿔 `value`·`hasArrow`와 함께 쓰지 않는다 */
type SettingsListGroupItemSuffixProps =
  | {
      value?: ReactNode;
      /** 누르면 다른 화면이나 시트로 가지 않고 바로 일하는 행은 끈다 */
      hasArrow?: boolean;
      right?: never;
    }
  | { value?: never; hasArrow?: never; right: ReactNode };

type SettingsListGroupItemProps = SettingsListGroupItemBaseProps & SettingsListGroupItemSuffixProps;

function SettingsListGroupItem({
  label,
  description,
  icon,
  value,
  right,
  hasArrow = true,
  tone = 'default',
  isSelected = false,
  isDisabled = false,
  accessibilityState,
  className,
  ...props
}: SettingsListGroupItemProps) {
  const fontScaledSize = useFontScaledSize();
  const arrowSize = fontScaledSize(ARROW_ICON_SIZE);

  return (
    <ListGroup.Item
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected, disabled: isDisabled, ...accessibilityState }}
      disabled={isDisabled}
      className={cn(
        'min-h-13.5 py-2 active:bg-default',
        isSelected && 'mx-1.5 rounded-field bg-default px-2.5',
        isDisabled && 'opacity-disabled',
        className,
      )}
      {...props}
    >
      {icon != null && <ListGroup.ItemPrefix>{icon}</ListGroup.ItemPrefix>}
      <ListGroup.ItemContent>
        <Text size="b2" weight="semibold" color={tone}>
          {label}
        </Text>
        {description != null && (
          <Text size="b4" color="muted">
            {description}
          </Text>
        )}
      </ListGroup.ItemContent>
      {/* 좁아지면 값이 먼저 줄어 이름이 단어 중간에서 꺾이지 않는다. 값은 칸의 절반까지만 쓴다 */}
      <ListGroup.ItemSuffix className="max-w-1/2 shrink">
        {right ?? (
          <HStack align="center" gap={4} className="shrink">
            <Box className="shrink">{value}</Box>
            {hasArrow && (
              <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-muted" />
            )}
          </HStack>
        )}
      </ListGroup.ItemSuffix>
    </ListGroup.Item>
  );
}

interface SettingsListGroupItemLoadingProps {
  icon?: ReactNode;
  descriptionLines?: number;
  hasValue?: boolean;
}

function SettingsListGroupItemLoading({
  icon,
  descriptionLines = 0,
  hasValue = false,
}: SettingsListGroupItemLoadingProps) {
  const fontScaledSize = useFontScaledSize();
  const arrowSize = fontScaledSize(ARROW_ICON_SIZE);

  return (
    <HStack align="center" gap={12} className="min-h-13.5 px-4 py-2">
      {icon}
      <VStack flex={1}>
        <TextSkeleton size="b2" className="w-28" />
        {range(descriptionLines).map((line) => (
          <TextSkeleton key={line} size="b4" className="w-44" />
        ))}
      </VStack>
      <HStack align="center" gap={4}>
        {hasValue && <TextSkeleton size="b3" className="w-12" />}
        <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-track" />
      </HStack>
    </HStack>
  );
}
SettingsListGroupItem.Loading = SettingsListGroupItemLoading;

interface SettingsListGroupToggleProps extends Omit<
  ComponentProps<typeof ControlField>,
  'children'
> {
  label: string;
  /** 글자, 또는 상태에 따라 글자를 고르는 컴포넌트(설명 글자 모양 안에 그려진다) */
  description?: ReactNode;
  icon?: ReactNode;
}

function SettingsListGroupToggle({
  label,
  description,
  icon,
  className,
  ...props
}: SettingsListGroupToggleProps) {
  // heroui의 꺼진 바탕(default)은 카드 색과 거의 같아 안 보이고, 애니메이션 값이라 className으로 못 바꾼다
  const offColor = useResolvedColor('text-outline');
  const onColor = useThemeColor('accent');

  return (
    <ControlField
      className={cn('min-h-13.5 px-4 py-2', className)}
      // heroui ControlField 뿌리는 역할이 없어 스크린 리더가 켬·끔을 읽도록 스위치로 알린다
      accessibilityRole="switch"
      accessibilityState={{ checked: props.isSelected, disabled: props.isDisabled }}
      {...props}
    >
      {icon}
      <Box className="flex-1">
        <Text size="b2" weight="semibold">
          {label}
        </Text>
        {description != null && (
          <Text size="b4" color="muted">
            {description}
          </Text>
        )}
      </Box>
      <ControlField.Indicator>
        <Switch animation={{ backgroundColor: { value: [offColor, onColor] } }} />
      </ControlField.Indicator>
    </ControlField>
  );
}

interface SettingsListGroupToggleLoadingProps {
  hasDescription?: boolean;
}

function SettingsListGroupToggleLoading({
  hasDescription = false,
}: SettingsListGroupToggleLoadingProps) {
  return (
    <HStack align="center" gap={12} className="min-h-13.5 px-4 py-2">
      <VStack flex={1}>
        <TextSkeleton size="b2" className="w-24" />
        {hasDescription && <TextSkeleton size="b4" className="w-48" />}
      </VStack>
      <Skeleton className="h-6 w-12 rounded-full" />
    </HStack>
  );
}
SettingsListGroupToggle.Loading = SettingsListGroupToggleLoading;

const ITEM_ICON_SIZE = 24;

interface SettingsListGroupIconProps {
  Icon: DuotoneIcon;
  tone?: SettingsListGroupTone;
}

function SettingsListGroupIcon({ Icon: Glyph, tone = 'default' }: SettingsListGroupIconProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ITEM_ICON_SIZE);

  return (
    <Box accessible={false} importantForAccessibility="no">
      {/* 선은 글자색이라야 다크의 진한 주황 면 위에서 안쪽 그림이 읽힌다 */}
      <Glyph
        width={iconSize}
        height={iconSize}
        {...(tone === 'danger'
          ? { colorClassName: 'text-danger-soft-foreground', faceColorClassName: 'text-danger/20' }
          : { colorClassName: 'text-foreground' })}
      />
    </Box>
  );
}
SettingsListGroup.Icon = SettingsListGroupIcon;

interface SettingsListGroupRadioProps extends Omit<
  ComponentProps<typeof RadioGroup.Item>,
  'children'
> {
  label: string;
  description?: string;
  icon?: ReactNode;
  /** 라디오 앞에 둘 짧은 표시(추천 칩 등). 글자와 같은 흐름에 놓여 큰 글꼴에서도 겹치지 않는다 */
  badge?: ReactNode;
}

/** `RadioGroup` 안에서 `.Item`과 같은 글자·여백으로 고르는 행. 오른쪽 화살표 자리에 라디오를 둔다 */
function SettingsListGroupRadio({
  label,
  description,
  icon,
  badge,
  className,
  accessibilityLabel,
  ...props
}: SettingsListGroupRadioProps) {
  const { value: selectedValue } = useRadioGroup();

  return (
    <RadioGroup.Item
      // 라디오 루트가 글자를 묶어 읽지 않는 기기에서도 줄 이름이 읽히게 한다
      accessibilityLabel={accessibilityLabel ?? compact([label, description]).join(', ')}
      className={cn('min-h-13.5 px-4 py-2 active:bg-default disabled:opacity-disabled', className)}
      {...props}
    >
      {icon}
      <Box className="flex-1">
        <Text size="b2" weight={selectedValue === props.value ? 'bold' : 'semibold'}>
          {label}
        </Text>
        {description != null && (
          <Text size="b4" color="muted">
            {description}
          </Text>
        )}
      </Box>
      {badge}
      <Radio />
    </RadioGroup.Item>
  );
}

function SettingsListGroupRadioLoading({ icon }: { icon?: ReactNode }) {
  return (
    <HStack align="center" gap={12} className="min-h-13.5 px-4 py-2">
      {icon}
      <VStack flex={1}>
        <TextSkeleton size="b2" className="w-24" />
      </VStack>
      <Skeleton className="size-6 rounded-full" />
    </HStack>
  );
}
SettingsListGroupRadio.Loading = SettingsListGroupRadioLoading;

interface SettingsListGroupSegmentProps {
  isFirst: boolean;
  isLast: boolean;
  /** 첫 조각에만 그리는 카드 제목 */
  label?: string;
  children: ReactNode;
}

/** 가상 목록의 행 하나를 카드 조각으로 그린다. 행마다 그려도 이어 붙이면 `SettingsListGroup` 한 장처럼 보인다 */
function SettingsListGroupSegment({
  isFirst,
  isLast,
  label,
  children,
}: SettingsListGroupSegmentProps) {
  return (
    <Box
      className={cn(
        'overflow-hidden bg-surface',
        isFirst && 'rounded-t-3xl pt-1.5',
        isLast && 'rounded-b-3xl pb-1.5',
      )}
    >
      {isFirst && label != null && <SettingsListGroupLabel label={label} />}
      {!isFirst && <SettingsListGroup.Separator />}
      {children}
    </Box>
  );
}
SettingsListGroup.Segment = SettingsListGroupSegment;

// `.Loading`을 단 부속은 함수 선언이어야 TS가 그 속성을 안다
SettingsListGroup.Item = SettingsListGroupItem;
SettingsListGroup.Toggle = SettingsListGroupToggle;
SettingsListGroup.Radio = SettingsListGroupRadio;

/** 행 오른쪽 값 글자(현재 설정·개수·상태). 화살표 앞에 같은 크기·색으로 놓인다 */
function SettingsListGroupValue(props: Omit<TextProps, 'size' | 'color'>) {
  return <Text size="b3" color="muted" {...props} />;
}
SettingsListGroup.Value = SettingsListGroupValue;

interface SettingsListGroupCustomProps {
  children: ReactNode;
  /** 안쪽 줄 사이 간격(기본 12) */
  gap?: number;
  className?: string;
}

function SettingsListGroupCustom({ children, gap = 12, className }: SettingsListGroupCustomProps) {
  return (
    <VStack gap={gap} className={cn('px-4 py-3', className)}>
      {children}
    </VStack>
  );
}
SettingsListGroup.Custom = SettingsListGroupCustom;

function SettingsListGroupError({ reset }: QueryErrorFallbackProps) {
  return (
    <SettingsListGroup>
      <QueryErrorFallback placement="inline" reset={reset} />
    </SettingsListGroup>
  );
}
SettingsListGroup.Error = SettingsListGroupError;

function SettingsListGroupEmpty(props: ComponentProps<typeof Result>) {
  return (
    <Box className="rounded-3xl border border-dashed border-separator bg-surface">
      <Result placement="inline" {...props} />
    </Box>
  );
}
SettingsListGroup.Empty = SettingsListGroupEmpty;

function SettingsListGroupSeparator() {
  return <HeroSeparator className="mx-4" />;
}
SettingsListGroup.Separator = SettingsListGroupSeparator;

export interface SettingsScreenLayoutProps extends ComponentProps<typeof ScrollView> {
  gap?: ComponentProps<typeof ReadableContent>['gap'];
}

export function SettingsScreenLayout({ gap = 12, children, ...props }: SettingsScreenLayoutProps) {
  return (
    <SafeAreaScrollView className="flex-1 bg-background" {...props}>
      <ReadableContent gap={gap} className="px-4 pt-5 pb-4">
        {children}
      </ReadableContent>
    </SafeAreaScrollView>
  );
}
