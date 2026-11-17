/** Why reading the picture failed, in terms the UI can explain to a person. */
export type OcrFailure = 'unavailable' | 'failed';

export class OcrError extends Error {
  constructor(
    public readonly reason: OcrFailure,
    cause?: unknown,
  ) {
    super(`Text recognition ${reason}`, { cause });
    this.name = 'OcrError';
  }
}
