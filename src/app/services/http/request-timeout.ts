/** Maximum duration of one read, including its response body. No retries. */
export const READ_TIMEOUT_MS = 15000;

export class RequestTimeoutError extends Error {
  constructor(subject: string) {
    super(`${subject}. Das Zeitlimit wurde überschritten. Bitte versuchen Sie es erneut.`);
    this.name = 'RequestTimeoutError';
  }
}

/** The race also bounds adapters that fail to reject when their signal is aborted. */
export async function withRequestTimeout<T>(
  read: (signal: AbortSignal) => Promise<T>,
  subject: string,
  milliseconds = READ_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new RequestTimeoutError(subject));
      controller.abort();
    }, milliseconds);
  });
  try {
    return await Promise.race([read(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
