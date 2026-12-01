import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ListInventoryItemsQueryDto } from '../../inventory-items/application/dto/list-inventory-items-query.dto';
import { ExportProjectImagesZipUseCase } from '../application/use-cases/export-project-images-zip.use-case';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiValidationErrorResponse,
} from '../../../common/swagger/api-error-responses';
import { RequirePermissions } from '../../auth/presentation/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../auth/presentation/guards/permissions.guard';
import {
  AuthenticatedUser,
  SessionAuthGuard,
} from '../../auth/presentation/guards/session-auth.guard';
import {
  ConfirmInventoryItemImageUploadDto,
  CreateInventoryItemImageUploadDto,
} from '../application/dto/inventory-item-image-inputs';
import {
  InventoryItemImageDownloadUrlResponseDto,
  InventoryItemImageListResponseDto,
  InventoryItemImageResponseDto,
  InventoryItemImageUploadUrlResponseDto,
} from '../application/dto/inventory-item-image-response.dto';
import { ListInventoryItemImagesQueryDto } from '../application/dto/list-inventory-item-images-query.dto';
import { InventoryItemImageActorContext } from '../application/services/inventory-item-image-scope.service';
import { ConfirmInventoryItemImageUploadUseCase } from '../application/use-cases/confirm-inventory-item-image-upload.use-case';
import { CreateInventoryItemImageDownloadUrlUseCase } from '../application/use-cases/create-inventory-item-image-download-url.use-case';
import { CreateInventoryItemImageUploadUrlUseCase } from '../application/use-cases/create-inventory-item-image-upload-url.use-case';
import { GetInventoryItemImageUseCase } from '../application/use-cases/get-inventory-item-image.use-case';
import { ListInventoryItemImagesUseCase } from '../application/use-cases/list-inventory-item-images.use-case';
import { RemoveInventoryItemImageUseCase } from '../application/use-cases/remove-inventory-item-image.use-case';

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

@ApiTags('Inventory Item Images')
@ApiBearerAuth()
@Controller()
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class InventoryItemImagesController {
  constructor(
    private readonly createUploadUrl: CreateInventoryItemImageUploadUrlUseCase,
    private readonly confirmUpload: ConfirmInventoryItemImageUploadUseCase,
    private readonly listImages: ListInventoryItemImagesUseCase,
    private readonly getImage: GetInventoryItemImageUseCase,
    private readonly createDownloadUrl: CreateInventoryItemImageDownloadUrlUseCase,
    private readonly removeImage: RemoveInventoryItemImageUseCase,
    private readonly imagesZip: ExportProjectImagesZipUseCase,
  ) {}

  @Get('projects/:projectId/inventory-item-images/zip')
  @RequirePermissions(
    'inventory-items:read',
    'inventory-item-images:read',
    'inventory-item-images:download',
    'inventory-item-images:export-zip',
  )
  @ApiOperation({
    summary:
      'Fotos dos itens em ZIP (aceita os mesmos filtros da lista de itens)',
  })
  @ApiParam({ name: 'projectId', type: 'integer', format: 'int64' })
  async downloadZip(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() q: ListInventoryItemsQueryDto,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const plate = (value?: string) =>
      value
        ?.trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '') || undefined;
    const zip = await this.imagesZip.prepare(
      projectId,
      {
        status: q.status,
        oldPlate: plate(q.old_plate),
        newPlate: plate(q.new_plate),
        description: q.description,
        search: q.search,
        columns: {
          unit_text: q.unit_text,
          address_text: q.address_text,
          location_text: q.location_text,
          brand: q.brand,
          model: q.model,
          source: q.source,
        },
        createdById: q.created_by_id,
      },
      this.toActor(req),
    );
    res.status(200);
    res.type('application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${zip.fileName}"`,
    );
    res.setHeader('X-Images', String(zip.images));
    try {
      await zip.write({
        // Respeita a contrapressão: só lê a próxima foto quando a resposta drenar.
        write: (chunk) =>
          res.write(chunk)
            ? Promise.resolve()
            : new Promise<void>((resolve, reject) => {
                res.once('drain', resolve);
                res.once('close', () => reject(new Error('Conexão encerrada')));
              }),
        end: () => new Promise<void>((resolve) => res.end(resolve)),
      });
    } catch (error) {
      // Cabeçalho já enviado: só resta interromper a transferência.
      res.destroy(error as Error);
    }
  }

  @Post('projects/:projectId/inventory-items/:itemId/images/upload-url')
  @HttpCode(201)
  @RequirePermissions('inventory-item-images:create')
  @ApiOperation({ summary: 'Solicitar upload URL de imagem do item' })
  @ApiParam({ name: 'projectId', type: 'integer', format: 'int64' })
  @ApiParam({ name: 'itemId', type: 'integer', format: 'int64' })
  @ApiCreatedResponse({ type: InventoryItemImageUploadUrlResponseDto })
  @ApiValidationErrorResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse(
    'Mutacao bloqueada',
    'A situação do projeto não permite esta operação.',
  )
  async requestUploadUrl(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: CreateInventoryItemImageUploadDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.createUploadUrl.execute(
      projectId,
      itemId,
      dto,
      this.toActor(req),
    );
  }

  @Post(
    'projects/:projectId/inventory-items/:itemId/images/:imageId/confirm-upload',
  )
  @HttpCode(200)
  @RequirePermissions('inventory-item-images:update')
  @ApiOperation({ summary: 'Confirmar upload de imagem do item' })
  @ApiOkResponse({ type: InventoryItemImageResponseDto })
  @ApiValidationErrorResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse(
    'Mutacao bloqueada',
    'A situação do projeto não permite esta operação.',
  )
  async confirmUploadUrl(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @Body() dto: ConfirmInventoryItemImageUploadDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.confirmUpload.execute(
      projectId,
      itemId,
      imageId,
      dto ?? {},
      this.toActor(req),
    );
  }

  @Get('projects/:projectId/inventory-items/:itemId/images')
  @RequirePermissions('inventory-item-images:read')
  @ApiOperation({ summary: 'Listar imagens do item' })
  @ApiOkResponse({ type: InventoryItemImageListResponseDto })
  async list(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Query() query: ListInventoryItemImagesQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.listImages.execute(projectId, itemId, query, this.toActor(req));
  }

  @Get('projects/:projectId/inventory-items/:itemId/images/:imageId')
  @RequirePermissions('inventory-item-images:read')
  @ApiOperation({ summary: 'Consultar imagem do item' })
  @ApiOkResponse({ type: InventoryItemImageResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async getByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.getImage.execute(imageId, this.toActor(req), {
      projectId,
      itemId,
    });
  }

  @Post(
    'projects/:projectId/inventory-items/:itemId/images/:imageId/download-url',
  )
  @HttpCode(200)
  @RequirePermissions('inventory-item-images:download')
  @ApiOperation({ summary: 'Gerar download URL de imagem do item' })
  @ApiOkResponse({ type: InventoryItemImageDownloadUrlResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse(
    'Imagem indisponivel',
    'Só imagens já enviadas podem ser baixadas.',
  )
  async requestDownloadUrl(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.createDownloadUrl.execute(imageId, this.toActor(req), {
      projectId,
      itemId,
    });
  }

  @Post('projects/:projectId/inventory-items/:itemId/images/:imageId/remove')
  @HttpCode(200)
  @RequirePermissions('inventory-item-images:remove')
  @ApiOperation({ summary: 'Remover imagem logicamente' })
  @ApiOkResponse({ type: InventoryItemImageResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse(
    'Mutacao bloqueada',
    'A situação do projeto não permite esta operação.',
  )
  async remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Param('imageId', ParseIntPipe) imageId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.removeImage.execute(
      projectId,
      itemId,
      imageId,
      this.toActor(req),
    );
  }

  @Get('inventory-item-images/:id')
  @RequirePermissions('inventory-item-images:read')
  @ApiOperation({ summary: 'Consultar imagem globalmente' })
  @ApiOkResponse({ type: InventoryItemImageResponseDto })
  async getById(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.getImage.execute(id, this.toActor(req));
  }

  @Post('inventory-item-images/:id/download-url')
  @HttpCode(200)
  @RequirePermissions('inventory-item-images:download')
  @ApiOperation({ summary: 'Gerar download URL globalmente' })
  @ApiOkResponse({ type: InventoryItemImageDownloadUrlResponseDto })
  async requestDownloadUrlById(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.createDownloadUrl.execute(id, this.toActor(req));
  }

  private toActor(req: AuthenticatedRequest): InventoryItemImageActorContext {
    return {
      id: req.user!.id,
      systemRoles: req.user!.systemRoles,
      organizationId: req.user!.organizationId,
    };
  }
}
