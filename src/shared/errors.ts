/** Thrown for any user-correctable problem. Carries every message so the UI can show them all at once. */
export class ValidationError extends Error {
  readonly messages: string[];
  constructor(messages: string | string[]) {
    const list = Array.isArray(messages) ? messages : [messages];
    super(list.join('\n'));
    this.name = 'ValidationError';
    this.messages = list;
  }
}

export function assertValid(errors: string[]): void {
  if (errors.length > 0) throw new ValidationError(errors);
}
