import { FULL_RATE } from '@aido/api/vocabulary';
import { z } from 'zod';

export const completionRateSchema = z.number().min(0).max(FULL_RATE);
