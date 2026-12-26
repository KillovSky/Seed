export interface Logger {
  info(message: string): void;
  error(message: string, cause?: unknown): void;
}

export function createLogger(scope: string): Logger {
  return {
    info: (message) => console.log(`[${scope}] ${message}`),
    error: (message, cause) => console.error(`[${scope}] ${message}`, cause ?? ''),
  };
}
