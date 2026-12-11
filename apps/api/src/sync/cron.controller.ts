import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../config/config';
import { Public, SkipCsrf } from '../common/decorators';
import { safeEqual } from '../common/guards';
import { RetentionService } from '../retention/retention.service';
import { SyncService } from './sync.service';

/**
 * Called by Vercel Cron (vercel.json "crons"), which sends "Authorization: Bearer CRON_SECRET".
 * Does what the in-process timers do on a long-running server: sync every project, then
 * apply the retention policy. Waits for both, so the function stays alive until they end.
 */
@Controller('cron')
export class CronController {
  constructor(
    private readonly sync: SyncService,
    private readonly retention: RetentionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('sync')
  @Public()
  @SkipCsrf()
  @SkipThrottle()
  async run(@Req() req: Request): Promise<{ synced: boolean }> {
    const secret = this.config.CRON_SECRET;
    if (!secret) throw new NotFoundException();
    if (!safeEqual(req.get('authorization') ?? '', `Bearer ${secret}`))
      throw new UnauthorizedException();
    const synced = this.config.SYNC_DISABLED
      ? false
      : await this.sync.run('schedule', {}).then(
          () => true,
          () => false,
        );
    await this.retention.scheduled();
    return { synced };
  }
}
