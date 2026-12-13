import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import * as XLSX from 'xlsx';
import { safeSpreadsheetText } from '../project-dashboard/presentation/organization-overview.controller';
import { RequirePermissions } from '../auth/presentation/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../auth/presentation/guards/permissions.guard';
import {
  AuthenticatedUser,
  SessionAuthGuard,
} from '../auth/presentation/guards/session-auth.guard';
import { ProjectActorContext } from '../projects/application/services/project-scope.service';
import {
  CommunicationQueryDto,
  ListOrganizationPreparationsQueryDto,
  CreatePreparationDto,
  CreateTemplateDto,
  HistoryQueryDto,
  RestoreEmailDto,
  RevisionDto,
  SaveEmailDto,
  SaveMessageDto,
  RenameQuestionDto,
  RestoreMessageDto,
  TransitionDto,
  SaveAnswersDto,
  UpdatePreparationDto,
  UpdateTemplateDto,
} from './preparation.dto';
import { PreparationService } from './preparation.service';
interface PreparationRequest extends Request {
  user?: AuthenticatedUser;
}
function actor(req: PreparationRequest): ProjectActorContext {
  return {
    id: req.user!.id,
    organizationId: req.user!.organizationId,
    systemRoles: req.user!.systemRoles,
    permissions: req.user!.permissions,
  };
}

@ApiTags('Project Preparation Templates')
@ApiBearerAuth()
@Controller('organizations/:organizationId/preparation-templates')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class PreparationTemplatesController {
  constructor(private readonly service: PreparationService) {}
  @Get()
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary: 'Listar modelos da organização, incluindo arquivados',
  })
  list(
    @Param('organizationId', ParseIntPipe) org: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.listTemplates(org, actor(req));
  }
  @Post()
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({ summary: 'Criar modelo e versão imutável inicial' })
  create(
    @Param('organizationId', ParseIntPipe) org: number,
    @Body() dto: CreateTemplateDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.createTemplate(org, dto, actor(req));
  }
  @Get(':id')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({ summary: 'Consultar modelo atual e índice de versões' })
  get(
    @Param('organizationId', ParseIntPipe) org: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.getTemplate(org, id, actor(req));
  }
  @Get(':id/versions/:version')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({ summary: 'Consultar versão histórica imutável' })
  version(
    @Param('organizationId', ParseIntPipe) org: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('version', ParseIntPipe) version: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.getVersion(org, id, version, actor(req));
  }
  @Patch(':id')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Publicar próxima versão; exige expected_version atual',
  })
  update(
    @Param('organizationId', ParseIntPipe) org: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTemplateDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.updateTemplate(org, id, dto, actor(req));
  }
  @Delete(':id')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary:
      'Arquivar modelo sem excluir versões ou instâncias; revision é current_version',
  })
  archive(
    @Param('organizationId', ParseIntPipe) org: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RevisionDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.archiveTemplate(org, id, dto.revision, actor(req));
  }
  @Post(':id/clone')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Clonar modelo exclusivamente dentro da organização de origem',
  })
  clone(
    @Param('organizationId', ParseIntPipe) org: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.cloneTemplate(org, id, actor(req));
  }
}

@ApiTags('Project Preparation')
@ApiBearerAuth()
@Controller('projects/:projectId/preparations')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class ProjectPreparationController {
  constructor(private readonly service: PreparationService) {}
  @Get('context')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'Dados autorizados do projeto, empresa, unidades vinculadas e responsáveis existentes',
  })
  context(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.context(projectId, actor(req));
  }
  @Get()
  @RequirePermissions('project-preparation:read')
  @ApiOperation({ summary: 'Listar instâncias independentes do projeto' })
  list(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.list(projectId, actor(req));
  }
  @Post()
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Criar instância com snapshot imutável de versão do modelo',
  })
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreatePreparationDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.create(projectId, dto, actor(req));
  }
  @Get(':id')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'Consultar respostas, aplicabilidade e progresso calculados no backend',
  })
  get(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.get(projectId, id, actor(req));
  }
  @Patch(':id')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Editar responsáveis, datas e observações com controle de revisão',
  })
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePreparationDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.update(projectId, id, dto, actor(req));
  }
  @Patch(':id/answers')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary:
      'Salvar lote atômico de respostas tipadas e validar condições no servidor',
  })
  answers(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveAnswersDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.saveAnswers(projectId, id, dto, actor(req));
  }
  @Post(':id/prefill')
  @HttpCode(200)
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary:
      'Preencher, sem sobrescrever, perguntas sem resposta a partir do contrato e das unidades',
  })
  prefill(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RevisionDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.prefill(projectId, id, dto.revision, actor(req));
  }
  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('project-preparation:read', 'project-preparation:approve')
  @ApiOperation({
    summary: 'Aprovar após resolver perguntas obrigatórias aplicáveis',
  })
  approve(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TransitionDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.transition(
      projectId,
      id,
      dto.revision,
      'approve',
      actor(req),
      dto.reason,
    );
  }
  @Post(':id/reopen')
  @HttpCode(200)
  @RequirePermissions('project-preparation:read', 'project-preparation:approve')
  @ApiOperation({ summary: 'Reabrir aprovação mantendo respostas e histórico' })
  reopen(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TransitionDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.transition(
      projectId,
      id,
      dto.revision,
      'reopen',
      actor(req),
      dto.reason,
    );
  }
  @Delete(':id')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({ summary: 'Arquivar instância sem exclusão física' })
  archive(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TransitionDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.transition(
      projectId,
      id,
      dto.revision,
      'archive',
      actor(req),
      dto.reason,
    );
  }
  @Get(':id/history')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary: 'Histórico com ator, data, antes/depois e cursor before_id',
  })
  history(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: HistoryQueryDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.history(projectId, id, actor(req), query.before_id);
  }
  @Get(':id/export')
  @RequirePermissions('project-preparation:read', 'project-preparation:export')
  @ApiOperation({
    summary:
      'Exportar o kick-off (.xlsx): só o visível, na numeração da tela, com observações',
  })
  async exportWorkbook(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
    @Res() res: Response,
  ) {
    const { rows, fileName } = await this.service.exportWorkbook(
      projectId,
      id,
      actor(req),
    );
    const sheet = XLSX.utils.aoa_to_sheet(
      rows.map((row) => row.map((cell) => safeSpreadsheetText(cell))),
    );
    sheet['!cols'] = [6, 10, 56, 13, 70, 50].map((wch) => ({ wch }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Kick-off');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  }
  @Get(':id/email')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'E-mail ao cliente gerado pelo modelo da organização, com a versão editada (se houver) e aviso de desatualizado; não envia',
  })
  email(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.email(projectId, id, actor(req));
  }
  @Put(':id/email')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({ summary: 'Salvar a versão editada do e-mail ao cliente' })
  saveEmail(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveEmailDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.saveEmail(projectId, id, dto, actor(req));
  }
  @Delete(':id/email')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Restaurar o e-mail original (descarta a versão editada)',
  })
  restoreEmail(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RestoreEmailDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.restoreEmail(
      projectId,
      id,
      dto.email_version,
      actor(req),
    );
  }
  @Get(':id/questions/:questionId/label')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary:
      'Nome do item no modelo atual e o texto original (edição na linha)',
  })
  questionLabel(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('questionId') questionId: string,
    @Req() req: PreparationRequest,
  ) {
    return this.service.questionLabel(projectId, id, questionId, actor(req));
  }
  @Put(':id/questions/:questionId/label')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary:
      'Editar o nome do item: nova versão do modelo; kick-offs em andamento recebem o novo texto',
  })
  renameQuestion(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('questionId') questionId: string,
    @Body() dto: RenameQuestionDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.renameQuestion(
      projectId,
      id,
      questionId,
      dto,
      actor(req),
    );
  }
  @Get(':id/guidance')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'Mensagem ao técnico (WhatsApp) gerada pelo modelo, com a versão editada (se houver) e aviso de desatualizada; não envia',
  })
  guidanceMessage(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.message('guidance', projectId, id, actor(req));
  }
  @Put(':id/guidance')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Salvar a versão editada: Mensagem ao técnico (WhatsApp)',
  })
  saveGuidanceMessage(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveMessageDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.saveMessage('guidance', projectId, id, dto, actor(req));
  }
  @Delete(':id/guidance')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Restaurar a original: Mensagem ao técnico (WhatsApp)',
  })
  restoreGuidanceMessage(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RestoreMessageDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.restoreMessage(
      'guidance',
      projectId,
      id,
      dto.version,
      actor(req),
    );
  }
  @Get(':id/group-message')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'Mensagem do grupo de WhatsApp gerada pelo modelo, com a versão editada (se houver) e aviso de desatualizada; não envia',
  })
  groupMessage(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: PreparationRequest,
  ) {
    return this.service.message('group', projectId, id, actor(req));
  }
  @Put(':id/group-message')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Salvar a versão editada: Mensagem do grupo de WhatsApp',
  })
  saveGroupMessage(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveMessageDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.saveMessage('group', projectId, id, dto, actor(req));
  }
  @Delete(':id/group-message')
  @RequirePermissions('project-preparation:read', 'project-preparation:edit')
  @ApiOperation({
    summary: 'Restaurar a original: Mensagem do grupo de WhatsApp',
  })
  restoreGroupMessage(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RestoreMessageDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.restoreMessage(
      'group',
      projectId,
      id,
      dto.version,
      actor(req),
    );
  }
  @Get(':id/communication')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary: 'Gerar prévia de texto autorizada; não envia mensagens',
  })
  communication(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: CommunicationQueryDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.communication(projectId, id, actor(req), query.channel);
  }
}
/** Resumo da organização do usuário (alerta da sub-aba Kick-off). */
@ApiTags('Project Preparation')
@ApiBearerAuth()
@Controller('project-preparations')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class PreparationSummaryController {
  constructor(private readonly service: PreparationService) {}
  @Get()
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'Lista geral de kick-offs (ou checklists) da organização, com busca, situação e progresso',
  })
  listOrganization(
    @Query() query: ListOrganizationPreparationsQueryDto,
    @Req() req: PreparationRequest,
  ) {
    return this.service.listOrganization(query, actor(req));
  }
  @Get('open-summary')
  @RequirePermissions('project-preparation:read')
  @ApiOperation({
    summary:
      'Quantidade de kick-offs não concluídos em projetos em operação da organização',
  })
  openSummary(@Req() req: PreparationRequest) {
    return this.service.openSummary(actor(req));
  }
}
