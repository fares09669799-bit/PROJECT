type LogLevel = 'info' | 'warn' | 'error';

function emit(level: LogLevel, scope: string, message: string, context?: unknown): void {
  const prefix = `[BakeManager:${scope}] ${message}`;
  if (context !== undefined) {
    console[level](prefix, context);
    return;
  }
  console[level](prefix);
}

export const logger = {
  info: (scope: string, message: string, context?: unknown) =>
    emit('info', scope, message, context),
  warn: (scope: string, message: string, context?: unknown) =>
    emit('warn', scope, message, context),
  error: (scope: string, message: string, context?: unknown) =>
    emit('error', scope, message, context),
};
