import { z } from 'zod';

import { todoCreateFormSchema } from './todo-create-form.schema';

/** 초안에는 제목 한도를 두지 않는다. 쓰던 글자를 잃지 않게 저장할 때만 검사한다 */
export const todoCreateDraftSchema = todoCreateFormSchema.extend({ title: z.string() });
