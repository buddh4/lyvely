import { createHmac } from 'node:crypto';
import { sign, verify } from 'hono/jwt';

/**
 * Signs tokens for one purpose, e.g. a link in a mail that confirms an action. They are stateless, so they stay valid
 * until they expire; use short lifetimes. Prefix purposes with the module id, e.g. `polls.close`.
 */
export class TokenService {
  private readonly secret: string;

  constructor(jwtSecret: string) {
    // A key of its own, so session cookies are never accepted as tokens, and tokens never as session cookies.
    this.secret = createHmac('sha256', jwtSecret).update('lyvely.tokens').digest('base64url');
  }

  /** A token for `subject`, e.g. a user or content id, with optional JSON `data`. */
  sign<TData = undefined>(purpose: string, payload: { subject: string; data?: TData }, ttlSeconds: number): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    return sign({ pur: purpose, sub: payload.subject, dat: payload.data ?? null, exp }, this.secret, 'HS256');
  }

  /** The subject and data of a valid token for `purpose`, or `undefined` if it is invalid, expired or for another purpose. */
  async verify<TData = undefined>(purpose: string, token: string): Promise<{ subject: string; data: TData } | undefined> {
    try {
      const claims = await verify(token, this.secret, 'HS256');
      if (claims.pur !== purpose || typeof claims.sub !== 'string') return undefined;
      return { subject: claims.sub, data: claims.dat as TData };
    } catch {
      return undefined;
    }
  }
}
