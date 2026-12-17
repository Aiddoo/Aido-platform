import { createCN } from 'tailwind-variants/lite';

import { mergeClasses } from './tailwind-merge-config';

export const cn = createCN({ twMerge: mergeClasses });
