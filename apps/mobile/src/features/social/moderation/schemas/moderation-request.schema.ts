import type { getBlockedUsersQuerySchema } from '@aido/api/contracts/user-block/v1';
import type { z } from 'zod';

export type BlockedUsersQuery = z.output<typeof getBlockedUsersQuerySchema>;
