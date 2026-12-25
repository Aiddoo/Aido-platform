import { catBadgeListResponseSchema } from "@aido/api/contracts/cat-badge/v1";
import type { z } from "zod";

export const CatBadgeListResponseDto = catBadgeListResponseSchema.meta({
  id: "CatBadgeListResponseDto",
});
export type CatBadgeListResponseDto = z.infer<typeof CatBadgeListResponseDto>;
