// Error shape shared by every endpoint: {"error":{"code","message","details"}} (Contract 3).
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

export const errors = {
  unauthorized: (msg = 'Cần đăng nhập') => new HttpError(401, 'UNAUTHORIZED', msg),
  forbidden: (msg = 'Bạn không có quyền thực hiện thao tác này') => new HttpError(403, 'FORBIDDEN', msg),
  notFound: (msg = 'Không tìm thấy') => new HttpError(404, 'NOT_FOUND', msg),
  badRequest: (code: string, msg: string, details?: Record<string, string>) => new HttpError(400, code, msg, details),
  conflict: (code: string, msg: string) => new HttpError(409, code, msg),
};

export function errorBody(e: HttpError) {
  return { error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } };
}
