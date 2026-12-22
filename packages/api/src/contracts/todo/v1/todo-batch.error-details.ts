import { z } from "zod";

/** TODO_0848 공개 상세 */
export const todoBatchLineRejectedErrorDetailsSchema = z
  .object({
    index: z.int().nonnegative().meta({ description: "만들 수 없는 줄의 요청 안 위치 (0부터)" }),
    code: z.string().meta({ description: "그 줄 하나를 할 일 생성으로 보냈다면 받았을 오류 코드" }),
  })
  .meta({ description: "일괄 만들기에서 막힌 줄 상세" });

export type TodoBatchLineRejectedErrorDetails = z.infer<
  typeof todoBatchLineRejectedErrorDetailsSchema
>;
