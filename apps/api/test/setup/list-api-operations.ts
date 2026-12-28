import type { OpenAPIObject } from "@nestjs/swagger";

const METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "trace"] as const;

export function listApiOperations(paths: OpenAPIObject["paths"]) {
  return Object.entries(paths).flatMap(([path, item]) =>
    METHODS.flatMap((method) => {
      const operation = item[method];
      if (operation == null) {
        return [];
      }
      return [
        {
          method,
          path,
          route: `${method.toUpperCase()} ${path}`,
          operation,
        },
      ];
    }),
  );
}
