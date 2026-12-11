import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  asOfQuery,
  type AsOfQuery,
  dismissDelayBody,
  teamSummaryBody,
  type TeamAiSummary,
  type TeamSummaryBody,
  workItemId,
  type DismissDelayBody,
  workItemListQuery,
  type Paged,
  type WhyStuckSuggestion,
  type WorkItemAiSummary,
  type WorkItemDetail,
  type WorkItemListQuery,
  type WorkItemSummary,
} from '@ado-metrics/shared';
import { CurrentUser } from '../common/decorators';
import { ProjectAccessGuard } from '../common/guards';
import type { SessionUser } from '../common/session.types';
import { ZodPipe } from '../common/zod-validation.pipe';
import { SummaryService } from './summary.service';
import { WorkItemsService } from './work-items.service';

@Controller('projects/:projectId/work-items')
@UseGuards(ProjectAccessGuard)
export class WorkItemsController {
  constructor(
    private readonly items: WorkItemsService,
    private readonly summaries: SummaryService,
  ) {}

  /** Whether AI summaries are set up, so the page knows to show the button. */
  @Get('summary-enabled')
  summaryEnabled(): { enabled: boolean } {
    return { enabled: this.summaries.enabled };
  }

  /** AI summary of the whole team's work, from the facts the Overview page shows. */
  @Post('team-summary')
  @HttpCode(200)
  teamSummary(@Body(new ZodPipe(teamSummaryBody)) body: TeamSummaryBody): Promise<TeamAiSummary> {
    return this.summaries.summariseTeam(body.facts);
  }

  /** AI summary of the story, its tasks and its parent. Only runs when someone asks. */
  @Post(':id/summary')
  @HttpCode(200)
  summary(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @CurrentUser() user: SessionUser,
  ): Promise<WorkItemAiSummary> {
    return this.summaries.summarise(projectId, id, user);
  }

  /** AI guess at why a delayed item is stuck. Saves nothing; a person confirms it as a delay reason. */
  @Post(':id/why-stuck')
  @HttpCode(200)
  whyStuck(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @CurrentUser() user: SessionUser,
  ): Promise<WhyStuckSuggestion> {
    return this.summaries.whyStuck(projectId, id, user);
  }

  @Get('feature-owners')
  featureOwners(@Param('projectId') projectId: string) {
    return this.items.featureOwners(projectId);
  }

  /** The first day with change history: the earliest month the Overview can show. */
  @Get('history-start')
  historyStart(@Param('projectId') projectId: string) {
    return this.items.historyStart(projectId);
  }

  /** Every story as it was at a past moment, rebuilt from the saved change history. */
  @Get('as-of')
  asOf(
    @Param('projectId') projectId: string,
    @Query(new ZodPipe(asOfQuery)) q: AsOfQuery,
    @CurrentUser() user: SessionUser,
  ): Promise<WorkItemSummary[]> {
    return this.items.asOf(projectId, new Date(q.at), q.teamId, user);
  }

  @Get()
  list(
    @Param('projectId') projectId: string,
    @Query(new ZodPipe(workItemListQuery)) q: WorkItemListQuery,
    @CurrentUser() user: SessionUser,
  ): Promise<Paged<WorkItemSummary>> {
    return this.items.list(projectId, q, user);
  }

  /** Redirects to the work item in Azure DevOps, so lists can link out without its URL. */
  @Get(':id/open')
  async open(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @Res() res: Response,
  ): Promise<void> {
    res.redirect(302, await this.items.adoUrl(projectId, id));
  }

  @Get(':id')
  detail(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @CurrentUser() user: SessionUser,
  ): Promise<WorkItemDetail> {
    return this.items.detail(projectId, id, user);
  }

  /** "Not a blocker": the comment's tags stop counting. */
  @Put(':id/comments/:commentId/ignore')
  @HttpCode(204)
  ignoreComment(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @Param('commentId', new ZodPipe(workItemId)) commentId: number,
    @CurrentUser() user: SessionUser,
  ): Promise<void> {
    return this.items.setCommentIgnored(projectId, id, commentId, true, user);
  }

  @Delete(':id/comments/:commentId/ignore')
  @HttpCode(204)
  unignoreComment(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @Param('commentId', new ZodPipe(workItemId)) commentId: number,
    @CurrentUser() user: SessionUser,
  ): Promise<void> {
    return this.items.setCommentIgnored(projectId, id, commentId, false, user);
  }

  /** "Not really late": keeps the flags but leaves the late count. */
  @Put(':id/dismissal')
  @HttpCode(204)
  dismiss(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @Body(new ZodPipe(dismissDelayBody)) body: DismissDelayBody,
    @CurrentUser() user: SessionUser,
  ): Promise<void> {
    return this.items.setDismissal(projectId, id, body.reason, user);
  }

  @Delete(':id/dismissal')
  @HttpCode(204)
  undismiss(
    @Param('projectId') projectId: string,
    @Param('id', new ZodPipe(workItemId)) id: number,
    @CurrentUser() user: SessionUser,
  ): Promise<void> {
    return this.items.setDismissal(projectId, id, null, user);
  }
}
