import { createTV } from 'tailwind-variants/lite';

import { mergeClasses } from './tailwind-merge-config';

export const tv = createTV({ twMerge: mergeClasses });
