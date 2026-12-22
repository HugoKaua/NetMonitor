export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Mensagem por campo, quando o servidor recusa um formulário. */
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type ValidationItem = { loc: (string | number)[]; msg: string };

export function toApiError(status: number, detail: unknown): ApiError {
  if (Array.isArray(detail)) {
    const fields: Record<string, string> = {};
    const general: string[] = [];
    for (const { loc, msg } of detail as ValidationItem[]) {
      const text = msg.replace(/^Value error, /, "");
      const field = loc[1];
      if (typeof field === "string") fields[field] = text;
      else general.push(text);
    }
    return new ApiError(status, general.join(". ") || "Confira os campos marcados.", fields);
  }
  return new ApiError(status, typeof detail === "string" ? detail : "O servidor não conseguiu responder.");
}
