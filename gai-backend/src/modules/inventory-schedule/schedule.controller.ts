import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermissions } from '../auth/presentation/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../auth/presentation/guards/permissions.guard';
import {
  SessionAuthGuard,
  type AuthenticatedUser,
} from '../auth/presentation/guards/session-auth.guard';
import { ScheduleService } from './schedule.service';
import {
  ScheduleAddRowsDto,
  ScheduleBulkDto,
  ScheduleDeleteQuery,
  ScheduleHistoryQuery,
  ScheduleOrderDto,
  ScheduleRevisionDto,
  ScheduleRowUpdateDto,
} from './schedule.dto';
import { SCHEDULE_EDIT, SCHEDULE_READ } from './schedule.policy';

interface ScheduleRequest extends Request {
  user: AuthenticatedUser;
}
function actor(req: ScheduleRequest) {
  return {
    id: req.user.id,
    organizationId: req.user.organizationId,
    systemRoles: req.user.systemRoles,
    permissions: req.user.permissions,
  };
}

@ApiTags('Inventory Schedule')
@ApiBearerAuth()
@Controller('projects/:projectId/inventory-schedule')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class ScheduleController {
  constructor(private readonly service: ScheduleService) {}

  @Get()
  @RequirePermissions(SCHEDULE_READ)
  @ApiOperation({
    summary:
      'Cronograma do inventário (acrescenta as unidades novas do kick-off)',
  })
  get(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.get(projectId, actor(req));
  }

  @Get('history')
  @RequirePermissions(SCHEDULE_READ)
  @ApiOperation({ summary: 'Histórico de alterações do cronograma' })
  history(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: ScheduleHistoryQuery,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.history(projectId, query, actor(req));
  }

  @Post('rows')
  @RequirePermissions(SCHEDULE_EDIT)
  @ApiOperation({ summary: 'Adicionar linhas ao cronograma' })
  add(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ScheduleAddRowsDto,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.addRows(projectId, dto, actor(req));
  }

  @Post('rows/bulk')
  @RequirePermissions(SCHEDULE_EDIT)
  @ApiOperation({ summary: 'Situação em lote ou limpar conteúdo das linhas' })
  bulk(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ScheduleBulkDto,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.bulk(projectId, dto, actor(req));
  }

  @Patch('rows/:rowId')
  @RequirePermissions(SCHEDULE_EDIT)
  @ApiOperation({
    summary: 'Alterar campos de uma linha (com a revisão da linha)',
  })
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('rowId', ParseIntPipe) rowId: number,
    @Body() dto: ScheduleRowUpdateDto,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.updateRow(projectId, rowId, dto, actor(req));
  }

  @Delete('rows/:rowId')
  @RequirePermissions(SCHEDULE_EDIT)
  @ApiOperation({ summary: 'Remover uma linha (com a revisão da linha)' })
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('rowId', ParseIntPipe) rowId: number,
    @Query() query: ScheduleDeleteQuery,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.deleteRow(projectId, rowId, query.revision, actor(req));
  }

  @Put('order')
  @RequirePermissions(SCHEDULE_EDIT)
  @ApiOperation({ summary: 'Reordenar as linhas (com a revisão da lista)' })
  order(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ScheduleOrderDto,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.reorder(projectId, dto, actor(req));
  }

  @Post('restore-suggestion')
  @RequirePermissions(SCHEDULE_EDIT)
  @ApiOperation({
    summary:
      'Restaurar sugestão: apaga as linhas e monta de novo pelo kick-off',
  })
  restore(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ScheduleRevisionDto,
    @Req() req: ScheduleRequest,
  ) {
    return this.service.restoreSuggestion(projectId, dto.revision, actor(req));
  }
}
