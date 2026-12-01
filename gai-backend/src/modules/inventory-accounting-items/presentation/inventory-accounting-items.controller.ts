import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import * as XLSX from 'xlsx';
import { RequirePermissions } from '../../auth/presentation/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../auth/presentation/guards/permissions.guard';
import {
  AuthenticatedUser,
  SessionAuthGuard,
} from '../../auth/presentation/guards/session-auth.guard';
import {
  ClassifyAccountingItemsDto,
  LinkInventoryItemDto,
  UpdateInventoryAccountingItemDto,
} from '../application/dto/inventory-accounting-item-inputs';
import {
  AccountingImportBatchListResponseDto,
  AccountingImportBatchResponseDto,
  InventoryAccountingItemListResponseDto,
  InventoryAccountingItemResponseDto,
} from '../application/dto/inventory-accounting-item-response.dto';
import {
  ListAccountingImportBatchesQueryDto,
  ListInventoryAccountingItemsQueryDto,
} from '../application/dto/list-inventory-accounting-items-query.dto';
import { InventoryAccountingItemActorContext } from '../application/services/inventory-accounting-item-scope.service';
import { InventoryAccountingItemsService } from '../application/services/inventory-accounting-items.service';

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/** Tamanho máximo do XLSX enviado (base contábil e observações físicas). */
const XLSX_IMPORT_MAX_BYTES = 20 * 1024 * 1024;

@ApiTags('Inventory Accounting Items')
@ApiBearerAuth()
@Controller('projects/:projectId')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class InventoryAccountingItemsController {
  constructor(private readonly service: InventoryAccountingItemsService) {}

  @Post('accounting-imports')
  @HttpCode(201)
  @RequirePermissions('inventory-accounting-items:import')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: XLSX_IMPORT_MAX_BYTES } }),
  )
  @ApiOperation({ summary: 'Importar base contabil XLSX' })
  @ApiParam({ name: 'projectId', type: 'integer', format: 'int64' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: AccountingImportBatchResponseDto })
  async importAccountingItems(
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile()
    file: { originalname: string; buffer: Buffer; mimetype?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.importFile(projectId, file, this.toActor(req));
  }

  @Get('accounting-imports')
  @RequirePermissions('inventory-accounting-items:read')
  @ApiOperation({ summary: 'Listar batches de importacao contabil' })
  @ApiOkResponse({ type: AccountingImportBatchListResponseDto })
  async listBatches(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: ListAccountingImportBatchesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.listBatches(projectId, query, this.toActor(req));
  }

  @Get('accounting-imports/template')
  @RequirePermissions('inventory-accounting-items:import')
  @ApiOperation({ summary: 'Baixar o modelo de planilha da base contábil' })
  downloadTemplate(@Res() res: Response) {
    // Cabeçalhos legíveis: a importação remove acentos e troca espaços por _,
    // então "Descrição 01" vira descricao_01 e assim por diante.
    const headers = [
      'Placa',
      'Descrição 01',
      'Descrição conta contábil',
      'Localização',
      'Data aquisição',
      'Valor aquisição',
      'Valor residual',
      'Cód base',
      'Código investor',
      'Número série',
      'Obs 1',
      'Obs 2',
      'Status',
    ];
    const example = [
      '000123',
      'Cadeira giratória',
      'Móveis e utensílios',
      'Sala 10',
      '2024-01-15',
      '1250.00',
      '800.00',
      'BASE-1',
      'INV-1',
      '',
      '',
      '',
      '',
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([headers, example]),
      'Base contábil',
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ['Coluna', 'Como preencher'],
        [
          'Placa',
          'Placa do bem na base do cliente. Placa, cód base e código investor identificam o bem na reimportação.',
        ],
        ['Descrição 01', 'Descrição do bem.'],
        ['Data aquisição', 'Data no formato AAAA-MM-DD (ou data do Excel).'],
        [
          'Valor aquisição / Valor residual',
          'Número com ponto decimal e até 2 casas, sem R$ (ex.: 1250.00).',
        ],
        [
          'Status',
          'Opcional: pending, divergent, not_found ou ignored. Vazio mantém a situação atual na reimportação.',
        ],
        [
          'Outras colunas',
          'Colunas não listadas são guardadas como informação extra do bem.',
        ],
        [
          'Limites',
          'Até 20 MB e 100.000 linhas por arquivo. Apague a linha de exemplo antes de importar.',
        ],
      ]),
      'Instruções',
    );
    return res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .attachment('modelo-base-contabil.xlsx')
      .send(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  }

  @Get('accounting-imports/:batchId')
  @RequirePermissions('inventory-accounting-items:read')
  @ApiOperation({ summary: 'Consultar batch de importacao contabil' })
  @ApiOkResponse({ type: AccountingImportBatchResponseDto })
  async getBatch(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('batchId', ParseIntPipe) batchId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.getBatch(projectId, batchId, this.toActor(req));
  }

  @Get('accounting-imports/:batchId/errors')
  @RequirePermissions('inventory-accounting-items:export-errors')
  @ApiOperation({ summary: 'Consultar erros de importacao contabil' })
  async getBatchErrors(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('batchId', ParseIntPipe) batchId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.getBatchErrors(projectId, batchId, this.toActor(req));
  }

  @Get('inventory-accounting-items')
  @RequirePermissions('inventory-accounting-items:read')
  @ApiOperation({ summary: 'Listar itens contabeis do project' })
  @ApiOkResponse({ type: InventoryAccountingItemListResponseDto })
  async listItems(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: ListInventoryAccountingItemsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.listItems(projectId, query, this.toActor(req));
  }

  @Get('inventory-accounting-items/:id')
  @RequirePermissions('inventory-accounting-items:read')
  @ApiOperation({ summary: 'Consultar item contabil' })
  @ApiOkResponse({ type: InventoryAccountingItemResponseDto })
  async getItem(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.getItem(projectId, id, this.toActor(req));
  }

  @Post('inventory-accounting-items/classification')
  @HttpCode(200)
  @RequirePermissions('inventory-accounting-items:update')
  @ApiOperation({
    summary:
      'Classificar a sobra contábil dos itens selecionados (NPI, ABRIR NF...)',
  })
  async classifyItems(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ClassifyAccountingItemsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.classifyItems(projectId, dto, this.toActor(req));
  }

  @Patch('inventory-accounting-items/:id')
  @RequirePermissions('inventory-accounting-items:update')
  @ApiOperation({ summary: 'Atualizar item contabil' })
  @ApiOkResponse({ type: InventoryAccountingItemResponseDto })
  async updateItem(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateInventoryAccountingItemDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.updateItem(projectId, id, dto, this.toActor(req));
  }

  @Post('inventory-accounting-items/:id/link')
  @HttpCode(200)
  @RequirePermissions('inventory-accounting-items:link')
  @ApiOperation({
    summary: 'Vincular manualmente a um item inventariado (1 para 1)',
  })
  @ApiOkResponse({ type: InventoryAccountingItemResponseDto })
  async link(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LinkInventoryItemDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.linkInventoryItem(
      projectId,
      id,
      dto.inventory_item_id,
      this.toActor(req),
    );
  }

  @Post('inventory-accounting-items/:id/unlink')
  @HttpCode(200)
  @RequirePermissions('inventory-accounting-items:link')
  @ApiOperation({
    summary: 'Desfazer o vínculo manual com o item inventariado',
  })
  @ApiOkResponse({ type: InventoryAccountingItemResponseDto })
  async unlink(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.linkInventoryItem(
      projectId,
      id,
      null,
      this.toActor(req),
    );
  }

  @Post('inventory-accounting-items/:id/deactivate')
  @HttpCode(200)
  @RequirePermissions('inventory-accounting-items:deactivate')
  @ApiOperation({ summary: 'Desativar item contabil' })
  @ApiOkResponse({ type: InventoryAccountingItemResponseDto })
  async deactivate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.changeStatus(
      projectId,
      id,
      'deactivate',
      this.toActor(req),
    );
  }

  @Post('inventory-accounting-items/:id/reactivate')
  @HttpCode(200)
  @RequirePermissions('inventory-accounting-items:reactivate')
  @ApiOperation({ summary: 'Reativar item contabil' })
  @ApiOkResponse({ type: InventoryAccountingItemResponseDto })
  async reactivate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.changeStatus(
      projectId,
      id,
      'reactivate',
      this.toActor(req),
    );
  }

  private toActor(
    req: AuthenticatedRequest,
  ): InventoryAccountingItemActorContext {
    return {
      id: req.user!.id,
      systemRoles: req.user!.systemRoles,
      organizationId: req.user!.organizationId,
    };
  }
}
