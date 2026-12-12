export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new ApiError(400, 'INVALID_INPUT', 'Revisá los datos ingresados.');
  return result.data;
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) return res.status(error.status).json({ code: error.code, message: error.message });
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ code: 'INVALID_REQUEST', message: 'No se pudo leer la solicitud.' });
  }
  if (error.code === 11000) return res.status(409).json({ code: 'CONFLICT', message: 'No se pudo guardar el registro.' });
  console.error(JSON.stringify({ event: 'request_failed', error: error.name, requestId: res.get('X-Request-Id') }));
  res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Ocurrió un error. Volvé a intentar.' });
}
