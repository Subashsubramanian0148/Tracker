import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { createAccountBody, updateAccountBody, type UserAccount } from '@ado-metrics/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, AppConfig } from '../config/config';
import { CurrentUser, Roles } from '../common/decorators';
import type { SessionUser } from '../common/session.types';
import { ZodPipe } from '../common/zod-validation.pipe';
import { AccountsService } from './accounts.service';

/** Admin → Users: who can sign in with a username and password. */
@Controller('admin/users')
@Roles('Admin')
export class AdminUsersController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  list(): Promise<UserAccount[]> {
    this.assertPasswordMode();
    return this.accounts.list();
  }

  @Post()
  async create(
    @Body(new ZodPipe(createAccountBody)) body: z.output<typeof createAccountBody>,
    @CurrentUser() actor: SessionUser,
    @Req() req: Request,
  ): Promise<UserAccount> {
    this.assertPasswordMode();
    const created = await this.accounts.create(body);
    await this.audit.record({
      action: 'user.create',
      outcome: 'success',
      actor,
      targetType: 'user',
      targetId: created.id,
      details: { username: created.username, role: created.role },
      req,
    });
    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateAccountBody)) body: z.output<typeof updateAccountBody>,
    @CurrentUser() actor: SessionUser,
    @Req() req: Request,
  ): Promise<UserAccount> {
    this.assertPasswordMode();
    const updated = await this.accounts.update(id, body, actor.id);
    await this.audit.record({
      action: body.password ? 'user.password_reset' : 'user.update',
      outcome: 'success',
      actor,
      targetType: 'user',
      targetId: id,
      details: { role: body.role },
      req,
    });
    return updated;
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: SessionUser,
    @Req() req: Request,
  ): Promise<void> {
    this.assertPasswordMode();
    await this.accounts.remove(id, actor.id);
    await this.audit.record({
      action: 'user.delete',
      outcome: 'success',
      actor,
      targetType: 'user',
      targetId: id,
      req,
    });
  }

  private assertPasswordMode() {
    if (this.config.AUTH_MODE !== 'password') throw new NotFoundException();
  }
}
