import type { ILogger } from '../interfaces/ILogger.js';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/**
 * Minimal, dependency-free logger implementing {@link ILogger}.
 *
 * - Respects a minimum level (lines below it are dropped).
 * - `child()` returns a logger that merges extra context into every line, which
 *   is how each request gets its correlation id attached automatically.
 * - Emits pretty text in development and single-line JSON otherwise, so logs
 *   stay readable locally and machine-parseable elsewhere.
 *
 * Being a class that implements an interface, it can be registered in the DI
 * container and swapped for any other logger without changing call sites.
 */
export class Logger implements ILogger {
  private readonly minWeight: number;

  constructor(
    private readonly level: LogLevel = 'debug',
    private readonly pretty: boolean = true,
    private readonly baseContext: Record<string, unknown> = {},
  ) {
    this.minWeight = LEVEL_WEIGHT[level];
  }

  child(context: Record<string, unknown>): ILogger {
    return new Logger(this.level, this.pretty, {
      ...this.baseContext,
      ...context,
    });
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.write('debug', message, meta);
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.write('info', message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.write('warn', message, meta);
  }

  error(message: string, meta?: Record<string, unknown>): void {
    this.write('error', message, meta);
  }

  private write(
    level: LogLevel,
    message: string,
    meta?: Record<string, unknown>,
  ): void {
    if (LEVEL_WEIGHT[level] < this.minWeight) return;

    const timestamp = new Date().toISOString();
    const context = { ...this.baseContext, ...(meta ?? {}) };
    const hasContext = Object.keys(context).length > 0;

    if (this.pretty) {
      const suffix = hasContext ? ` ${JSON.stringify(context)}` : '';
      // eslint-disable-next-line no-console
      console[this.consoleMethod(level)](
        `${timestamp} ${level.toUpperCase().padEnd(5)} ${message}${suffix}`,
      );
      return;
    }

    // eslint-disable-next-line no-console
    console[this.consoleMethod(level)](
      JSON.stringify({ timestamp, level, message, ...context }),
    );
  }

  private consoleMethod(level: LogLevel): 'debug' | 'info' | 'warn' | 'error' {
    return level;
  }
}
