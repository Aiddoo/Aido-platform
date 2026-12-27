import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { cn } from '@src/shared/utils/cn';
import { Checkbox as HeroCheckbox } from 'heroui-native';
import type { ComponentProps } from 'react';

import { ScallopedCheck } from '../scalloped-shape/scalloped-check';
import { ScallopedShape } from '../scalloped-shape/scalloped-shape';

/** heroui 기본 크기(`size-6`)와 같다 */
const CHECKBOX_SIZE_PT = 24;

type CheckboxProps = ComponentProps<typeof HeroCheckbox>;

/** 할 일의 도장과 같은 물결 모양 칸. 비었으면 테두리만, 고르면 강조색 도장이다 */
export function Checkbox({ className, children, ...props }: CheckboxProps) {
  return (
    <HeroCheckbox
      className={cn('overflow-visible rounded-none border-0 bg-transparent shadow-none', className)}
      {...props}
    >
      {children ?? <CheckboxStamp />}
    </HeroCheckbox>
  );
}

function CheckboxStamp() {
  const lineColor = useResolvedColor('text-outline');
  const accentColor = useResolvedColor('text-accent');

  return (
    <>
      <ScallopedShape size={CHECKBOX_SIZE_PT} lineColor={lineColor} />
      <HeroCheckbox.Indicator className="bg-transparent">
        <ScallopedCheck size={CHECKBOX_SIZE_PT} color={accentColor} />
      </HeroCheckbox.Indicator>
    </>
  );
}
