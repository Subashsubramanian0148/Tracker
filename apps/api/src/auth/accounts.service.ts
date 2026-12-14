import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AccountRole,
  ChangePasswordBody,
  createAccountBody,
  updateAccountBody,
  UserAccount,
} from '@ado-metrics/shared';
import type { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../config/config';
import { safeEqual } from '../common/guards';
import type { SessionUser } from '../common/session.types';
import { PrismaService } from '../prisma/prisma.service';
import type { UserAccount as AccountRow } from '../generated/prisma/client';
import { DUMMY_HASH, hashPassword, verifyPassword } from './passwords';

/** After this many wrong passwords in a row the account is locked for LOCK_MS. */
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60_000;

export type LoginFailure = 'invalid' | 'locked';

/** Username + password accounts (AUTH_MODE=password). */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** The session user for a correct username + password, or why not (always the same wording to the client). */
  async login(
    username: string,
    password: string,
  ): Promise<{ user: SessionUser } | { failure: LoginFailure }> {
    const bootstrapped = await this.bootstrapFirstAdmin(username, password);
    const row = bootstrapped ?? (await this.prisma.userAccount.findUnique({ where: { username } }));
    if (!row) {
      await verifyPassword(password, DUMMY_HASH);
      return { failure: 'invalid' };
    }
    if (row.lockedUntil && row.lockedUntil > new Date()) return { failure: 'locked' };
    if (!(await verifyPassword(password, row.passwordHash))) {
      const failed = row.failedAttempts + 1;
      await this.prisma.userAccount.update({
        where: { id: row.id },
        data:
          failed >= MAX_FAILED
            ? { failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }
            : { failedAttempts: failed },
      });
      return { failure: failed >= MAX_FAILED ? 'locked' : 'invalid' };
    }
    const updated = await this.prisma.userAccount.update({
      where: { id: row.id },
      data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    return { user: toSessionUser(updated) };
  }

  async changeOwnPassword(id: string, body: ChangePasswordBody): Promise<SessionUser> {
    const row = await this.prisma.userAccount.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    if (!(await verifyPassword(body.currentPassword, row.passwordHash)))
      throw new BadRequestException('Your current password is not right');
    if (body.newPassword === body.currentPassword)
      throw new BadRequestException('Choose a password you have not used here');
    const updated = await this.prisma.userAccount.update({
      where: { id },
      data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false },
    });
    return toSessionUser(updated);
  }

  async list(): Promise<UserAccount[]> {
    const rows = await this.prisma.userAccount.findMany({ orderBy: { displayName: 'asc' } });
    return rows.map(toDto);
  }

  async create(body: z.output<typeof createAccountBody>): Promise<UserAccount> {
    const username = body.username;
    if (await this.prisma.userAccount.findUnique({ where: { username } }))
      throw new ConflictException('That username is taken');
    const row = await this.prisma.userAccount.create({
      data: {
        username,
        displayName: body.displayName,
        email: body.email ?? null,
        jobTitle: body.jobTitle || null,
        role: body.role,
        passwordHash: await hashPassword(body.password),
        mustChangePassword: true,
      },
    });
    return toDto(row);
  }

  async update(
    id: string,
    body: z.output<typeof updateAccountBody>,
    actorId: string,
  ): Promise<UserAccount> {
    const row = await this.prisma.userAccount.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    if (body.role && body.role !== 'Admin' && row.role === 'Admin') await this.assertOtherAdmin(id);
    if (id === actorId && body.role && body.role !== row.role)
      throw new BadRequestException('You can’t change your own role');
    const updated = await this.prisma.userAccount.update({
      where: { id },
      data: {
        ...(body.displayName ? { displayName: body.displayName } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.jobTitle !== undefined ? { jobTitle: body.jobTitle || null } : {}),
        ...(body.role ? { role: body.role } : {}),
        ...(body.password
          ? {
              passwordHash: await hashPassword(body.password),
              mustChangePassword: true,
              failedAttempts: 0,
              lockedUntil: null,
            }
          : {}),
      },
    });
    // A new password or role takes effect now, not at the old session's expiry.
    if (body.password || (body.role && body.role !== row.role)) await this.endSessions(id);
    return toDto(updated);
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) throw new BadRequestException('You can’t remove your own account');
    const row = await this.prisma.userAccount.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    if (row.role === 'Admin') await this.assertOtherAdmin(id);
    await this.prisma.userAccount.delete({ where: { id } });
    await this.endSessions(id);
  }

  /** Signs the person out on every device. */
  private async endSessions(userId: string): Promise<void> {
    await this.prisma.$executeRaw`DELETE FROM "session" WHERE data->'user'->>'id' = ${userId}`;
  }

  private async assertOtherAdmin(id: string) {
    const others = await this.prisma.userAccount.count({
      where: { role: 'Admin', id: { not: id } },
    });
    if (others === 0) throw new BadRequestException('Keep at least one Admin');
  }

  /**
   * Day one: no accounts yet. A username in ADMIN_EMAILS with INITIAL_ADMIN_PASSWORD creates the
   * first Admin, who must pick a new password at once. Does nothing once any account exists.
   */
  private async bootstrapFirstAdmin(username: string, password: string) {
    const initial = this.config.INITIAL_ADMIN_PASSWORD;
    if (!initial || !this.config.ADMIN_EMAILS.includes(username)) return null;
    if ((await this.prisma.userAccount.count()) > 0) return null;
    if (!safeEqual(password, initial)) return null;
    return this.prisma.userAccount.create({
      data: {
        username,
        email: username.includes('@') ? username : null,
        displayName: username.split('@')[0] ?? username,
        role: 'Admin',
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
      },
    });
  }
}

function toSessionUser(row: AccountRow): SessionUser {
  return {
    id: row.id,
    displayName: row.displayName,
    email: row.email ?? '',
    ...(row.jobTitle ? { jobTitle: row.jobTitle } : {}),
    // Members get the lead role Microsoft sign-in gave non-admins, so nothing else changes.
    roles: row.role === 'Admin' ? ['Admin'] : ['TeamLead'],
    mustChangePassword: row.mustChangePassword,
  };
}

function toDto(row: AccountRow): UserAccount {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    jobTitle: row.jobTitle,
    role: (row.role === 'Admin' ? 'Admin' : 'Member') satisfies AccountRole,
    mustChangePassword: row.mustChangePassword,
    locked: !!row.lockedUntil && row.lockedUntil > new Date(),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
