import type { ComponentProps, ComponentType } from 'react';
import type { SvgProps } from 'react-native-svg';
import { withUniwind } from 'uniwind';

const LINE_COLOR = { fromClassName: 'colorClassName', styleProperty: 'color' } as const;

export function createStyledIcon<P extends SvgProps>(IconComponent: ComponentType<P>) {
  return withUniwind(IconComponent, { color: LINE_COLOR });
}

export type StyledIcon = ReturnType<typeof createStyledIcon>;

/** 옅은 면이 든 SVG에서 선만 그린다. 면은 뿌리 `fill`을 물려받으므로 뿌리를 비우면 사라진다 */
export function createLineIcon(IconComponent: ComponentType<SvgProps>) {
  return createStyledIcon((props: SvgProps) => <IconComponent {...props} fill="none" />);
}

/** 옅은 면이 든 SVG를 선(`colorClassName`)과 면(`faceColorClassName`) 두 색으로 그린다. 다크는 바탕이 어두워 면을 더 진하게 둔다 */
export function createDuotoneIcon(IconComponent: ComponentType<SvgProps>) {
  const DuotoneSvg = withUniwind(IconComponent, {
    color: LINE_COLOR,
    fill: { fromClassName: 'faceColorClassName', styleProperty: 'color' },
  });

  return function DuotoneIcon({
    faceColorClassName = 'text-main/32 dark:text-main/55',
    ...props
  }: ComponentProps<typeof DuotoneSvg>) {
    return <DuotoneSvg faceColorClassName={faceColorClassName} {...props} />;
  };
}

export type DuotoneIcon = ReturnType<typeof createDuotoneIcon>;
