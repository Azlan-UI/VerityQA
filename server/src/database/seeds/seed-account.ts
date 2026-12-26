import * as bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { User } from '../entities/user.entity';
import type { UserRole } from '../entities/user-role.enum';
import { UserStatus } from '../entities/user-status.enum';

export interface SeedAccount {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

/** Creates the account, or returns false and changes nothing if it exists. */
export async function seedAccount(
  dataSource: DataSource,
  { password, ...account }: SeedAccount,
): Promise<boolean> {
  const users = dataSource.getRepository(User);
  if (await users.existsBy({ email: account.email })) return false;
  const rounds = Number(process.env.ADMIN_SEED_BCRYPT_ROUNDS ?? 12);
  await users.save(
    users.create({
      ...account,
      passwordHash: await bcrypt.hash(
        password,
        Number.isFinite(rounds) ? rounds : 12,
      ),
      status: UserStatus.ACTIVE,
      // Whoever runs the seed answers for the address.
      emailVerifiedAt: new Date(),
    }),
  );
  return true;
}
