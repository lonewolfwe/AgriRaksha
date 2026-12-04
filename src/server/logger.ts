export type LogLevel = 'info' | 'warn' | 'error';

export interface LogMetadata {
  requestId?: string;
  route?: string;
  farmId?: string;
  sensorId?: string;
  durationMs?: number;
  [key: string]: unknown;
}

const isProd = process.env.NODE_ENV === 'production';

function emit(level: LogLevel, message: string, meta?: LogMetadata, err?: unknown) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'agriadvisor-api',
    env: isProd ? 'production' : 'development',
    message,
    ...(meta || {}),
    ...(err
      ? {
          error:
            err instanceof Error
              ? { name: err.name, message: err.message, stack: isProd ? undefined : err.stack }
              : String(err),
        }
      : {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export const logger = {
  info: (message: string, meta?: LogMetadata) => emit('info', message, meta),
  warn: (message: string, meta?: LogMetadata) => emit('warn', message, meta),
  error: (message: string, err?: unknown, meta?: LogMetadata) => emit('error', message, meta, err),
};
