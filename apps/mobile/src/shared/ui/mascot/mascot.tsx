import type { PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import disconnectedImage from '@assets/images/mascot/mascot-disconnected.webp';
import holdingBlackCatImage from '@assets/images/mascot/mascot-holding-black-cat.webp';
import holdingCreamCatImage from '@assets/images/mascot/mascot-holding-cream-cat.webp';
import holdingDefaultImage from '@assets/images/mascot/mascot-holding-default.webp';
import holdingOrangeTabbyImage from '@assets/images/mascot/mascot-holding-orange-tabby.webp';
import holdingRussianBlueImage from '@assets/images/mascot/mascot-holding-russian-blue.webp';
import holdingScottishFoldImage from '@assets/images/mascot/mascot-holding-scottish-fold.webp';
import holdingSiameseImage from '@assets/images/mascot/mascot-holding-siamese.webp';
import holdingTuxedoCatImage from '@assets/images/mascot/mascot-holding-tuxedo-cat.webp';
import holdingWhiteCatImage from '@assets/images/mascot/mascot-holding-white-cat.webp';
import seatedImage from '@assets/images/mascot/mascot-seated.webp';
import type { ComponentProps } from 'react';

import { Image } from '../image/image';

/** 프로필에서 고르는 고양이와 같은 아홉 가지다 */
export type MascotCoat = (typeof PROFILE_ICON_KEYS)[number];

const SITTING_IMAGES = { seated: seatedImage, disconnected: disconnectedImage } as const;

const HOLDING_IMAGES = {
  default: holdingDefaultImage,
  scottish_fold: holdingScottishFoldImage,
  orange_tabby: holdingOrangeTabbyImage,
  black_cat: holdingBlackCatImage,
  white_cat: holdingWhiteCatImage,
  siamese: holdingSiameseImage,
  russian_blue: holdingRussianBlueImage,
  cream_cat: holdingCreamCatImage,
  tuxedo_cat: holdingTuxedoCatImage,
} as const satisfies Record<MascotCoat, number>;

/** 그림의 가로÷세로. 부르는 쪽은 높이만 주고 폭은 여기서 정한다 */
const ASPECT_RATIOS = {
  seated: 120 / 112,
  disconnected: 200 / 112,
  holding: 104 / 111,
} as const;

type MascotPose =
  | {
      /** 비었을 때는 앉은 고양이, 못 찾았거나 못 불러왔을 때는 실이 끊긴 고양이 */
      pose: 'seated' | 'disconnected';
      coat?: never;
    }
  | { pose: 'holding'; coat: MascotCoat };

type MascotProps = Omit<ComponentProps<typeof Image>, 'source' | 'contentFit'> & MascotPose;

/** 아이두 고양이. 장식이라 화면 읽기에서 빠진다. 크기는 `className`의 높이로 정한다 */
export function Mascot({ pose, coat, style, ...props }: MascotProps) {
  const source = pose === 'holding' ? HOLDING_IMAGES[coat] : SITTING_IMAGES[pose];

  return (
    <Image
      source={source}
      contentFit="contain"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      accessibilityIgnoresInvertColors
      style={[{ aspectRatio: ASPECT_RATIOS[pose] }, style]}
      {...props}
    />
  );
}
