import type { ComponentProps, ComponentType } from 'react';
import type { SvgProps } from 'react-native-svg';
import { withUniwind } from 'uniwind';

const LINE_COLOR = { fromClassName: 'colorClassName', styleProperty: 'color' } as const;

/** SVG를 그대로 그린다. 조작 기호, 채운 그림, 브랜드 로고처럼 옅은 면이 없는 그림에 쓴다 */
export function createStyledIcon<P extends SvgProps>(IconComponent: ComponentType<P>) {
  return withUniwind(IconComponent, { color: LINE_COLOR });
}

export type StyledIcon = ReturnType<typeof createStyledIcon>;

/** 선(`colorClassName`)과 옅은 면(`faceColorClassName`) 두 색으로 그린다. 면은 SVG 뿌리의 `fill`을 물려받는다 */
export function createDuotoneIcon(IconComponent: ComponentType<SvgProps>) {
  const DuotoneSvg = withUniwind(IconComponent, {
    color: LINE_COLOR,
    fill: { fromClassName: 'faceColorClassName', styleProperty: 'color' },
  });

  return function DuotoneIcon({
    faceColorClassName = 'text-accent-face',
    ...props
  }: ComponentProps<typeof DuotoneSvg>) {
    return <DuotoneSvg faceColorClassName={faceColorClassName} {...props} />;
  };
}

export type DuotoneIcon = ReturnType<typeof createDuotoneIcon>;
