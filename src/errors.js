export class CaptureError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "CaptureError";
    this.code = code;
    this.details = details;
  }
}

export function captureError(code, message, details) {
  return new CaptureError(code, message, details);
}
