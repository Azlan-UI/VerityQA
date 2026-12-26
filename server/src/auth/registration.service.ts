import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { LessThan, MoreThan, Repository } from 'typeorm';
import { PendingRegistration } from '../database/entities/pending-registration.entity';
import { User } from '../database/entities/user.entity';
import { UserRole } from '../database/entities/user-role.enum';
import { MailService } from '../mail/mail.service';
import { isUniqueViolation } from './unique-violation';

const MINUTE = 60_000;
const VALID_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const MAX_PER_HOUR = 5;

const hashCode = (id: string, code: string) =>
  createHash('sha256').update(`${id}:${code}`).digest('hex');

/**
 * Sign-ups that wait for the code sent to their address. The answer is the
 * same whether or not the address has an account; only its owner is told.
 */
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    @InjectRepository(PendingRegistration)
    private readonly pending: Repository<PendingRegistration>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly mail: MailService,
  ) {}

  get isNeeded(): boolean {
    return this.mail.isEnabled;
  }

  /** Returns the number that this browser confirms its sign-up with. */
  async start(
    person: Pick<PendingRegistration, 'name' | 'email' | 'passwordHash'>,
  ): Promise<string> {
    const id = randomUUID();
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const now = Date.now();
    // Kept for an hour, to count how often an address was used.
    await this.pending.delete({
      createdAt: LessThan(new Date(now - 60 * MINUTE)),
    });
    const { email } = person;
    const [isTaken, recent] = await Promise.all([
      this.users.existsBy({ email }),
      this.pending.countBy({ email }),
    ]);
    // Nobody can fill a stranger's mailbox.
    if (recent >= MAX_PER_HOUR) {
      this.logger.warn('An address reached its hourly number of sign-ups');
      return id;
    }
    await this.pending.insert({
      ...person,
      id,
      codeHash: isTaken ? null : hashCode(id, code),
      expiresAt: new Date(now + VALID_MINUTES * MINUTE),
    });
    if (isTaken) {
      this.mail.sendLater(
        email,
        'You already have a VerityQA account',
        'Somebody tried to create a VerityQA account with this address, but it already has one.\n\n' +
          'If it was you, sign in instead. If not, you can ignore this message: nothing was changed.',
      );
    } else {
      this.mail.sendLater(
        email,
        `${code} is your VerityQA code`,
        `Your code is ${code}. Enter it on the page where you signed up, within ${VALID_MINUTES} minutes.\n\n` +
          'If you did not sign up, ignore this message. Never give the code to anybody.',
      );
    }
    return id;
  }

  async confirm(id: string, code: string): Promise<User> {
    // Counted in the database first, so parallel guesses are counted too.
    const counted = await this.pending.increment(
      {
        id,
        attempts: LessThan(MAX_ATTEMPTS),
        expiresAt: MoreThan(new Date()),
      },
      'attempts',
      1,
    );
    const found = counted.affected
      ? await this.pending.findOneBy({ id })
      : null;
    if (!found) {
      throw new BadRequestException(
        'This sign-up has expired or had too many wrong codes. Start again',
      );
    }
    if (found.codeHash !== hashCode(id, code)) {
      throw new BadRequestException('The code is not right');
    }
    try {
      return await this.pending.manager.transaction(async (manager) => {
        await manager.delete(PendingRegistration, { email: found.email });
        return manager.save(
          manager.create(User, {
            name: found.name,
            email: found.email,
            passwordHash: found.passwordHash,
            emailVerifiedAt: new Date(),
            role: UserRole.DEVELOPER,
          }),
        );
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new BadRequestException(
        'This address got an account in the meantime. Sign in instead',
      );
    }
  }
}
