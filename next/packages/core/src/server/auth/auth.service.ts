import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { createWorkspace } from '../workspaces/workspaces.service';
import type { SessionUser } from '../rpc/context';
import { findUserByEmail, toSessionUser } from '../users/users.service';
import { users } from '../users/users.tables';
import { hashPassword, verifyPassword } from './password';

export type RegisterFailure = 'email_taken' | 'registration_closed';

export type RegistrationMode = 'public' | 'invite' | 'none';

/** Creates a user with a private default workspace. */
export async function registerUser(
  db: Db,
  input: { email: string; password: string; displayName: string },
  mode: RegistrationMode
): Promise<Result<SessionUser, RegisterFailure>> {
  if (mode !== 'public') return fail('registration_closed');
  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    if (await findUserByEmail(tx, input.email)) return fail('email_taken');

    const [row] = await tx
      .insert(users)
      .values({ email: input.email.toLowerCase(), displayName: input.displayName, passwordHash })
      .returning();
    if (!row) throw new Error('User insert returned no row');

    const user = toSessionUser(row);
    await createWorkspace(tx, user, { name: user.displayName, handle: `u-${user.id}`, type: 'user', visibility: 'member' });
    return ok(user);
  });
}

/** Unknown email and wrong password share one reason, so the response doesn't reveal which emails exist. */
export type LoginFailure = 'invalid_credentials';

export async function authenticate(
  db: Db,
  email: string,
  password: string
): Promise<Result<SessionUser, LoginFailure>> {
  const user = await findUserByEmail(db, email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) return fail('invalid_credentials');
  return ok(toSessionUser(user));
}
