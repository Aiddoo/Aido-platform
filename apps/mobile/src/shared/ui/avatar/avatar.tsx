import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { cn } from '@src/shared/utils/cn';
import { Image as ExpoImage } from 'expo-image';
import { type AvatarRootProps, Avatar as HeroUIAvatar } from 'heroui-native';
import type { ComponentProps } from 'react';
import type { ImageSourcePropType } from 'react-native';

import { Box } from '../box/box';
import { ScallopedCheck } from '../scalloped-shape/scalloped-check';
import { getAvatarRecyclingKey } from './get-avatar-recycling-key';

const SELECTED_BADGE_SIZE_PT = 24;

interface AvatarProps extends AvatarRootProps {
  isSelected?: boolean;
}

export function Avatar({ isSelected, className, children, ...props }: AvatarProps) {
  const isSelectable = isSelected != null;
  const avatar = (
    <HeroUIAvatar
      className={cn(
        isSelectable && 'border-2',
        isSelectable && (isSelected ? 'border-accent' : 'border-separator'),
        className,
      )}
      {...props}
    >
      {children}
    </HeroUIAvatar>
  );

  // 고르지 않는 아바타는 싸지 않는다. 싸면 밖에서 준 자리(`absolute`)가 안쪽 상자에서만 먹는다
  if (!isSelectable) {
    return avatar;
  }

  return (
    <Box className="relative overflow-visible">
      {avatar}
      {isSelected && <SelectedBadge />}
    </Box>
  );
}

interface AvatarImageProps extends Omit<ComponentProps<typeof ExpoImage>, 'source' | 'style'> {
  source: ImageSourcePropType;
}

const AVATAR_IMAGE_STYLE = { width: '100%', height: '100%' } as const;

// HeroUI 페이드 인(opacity 0 → onLoad) 대신 expo-image로 바로 그린다. 다시 마운트돼 onLoad가 오지 않아도 보이고 디스크 캐시를 쓴다
function AvatarImage({ source, ...props }: AvatarImageProps) {
  return (
    <HeroUIAvatar.Image source={source} asChild>
      <ExpoImage
        style={AVATAR_IMAGE_STYLE}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={getAvatarRecyclingKey(source) ?? null}
        {...props}
      />
    </HeroUIAvatar.Image>
  );
}
Avatar.Image = AvatarImage;

function SelectedBadge() {
  const accentColor = useResolvedColor('text-accent');

  return (
    <Box className="absolute -top-1 -right-1 z-10">
      <ScallopedCheck size={SELECTED_BADGE_SIZE_PT} color={accentColor} />
    </Box>
  );
}
