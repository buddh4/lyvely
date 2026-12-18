import { pino, type Logger } from 'pino';
import pretty from 'pino-pretty';
import type { ResolvedConfig } from './config';

export type { Logger };

/** JSON lines for log collectors, or readable lines with `log.pretty` during development. */
export function createLogger({ level, pretty: readable }: ResolvedConfig['log']): Logger {
  return readable
    ? pino({ level }, pretty({ colorize: true, ignore: 'pid,hostname' }))
    : pino({ level });
}
