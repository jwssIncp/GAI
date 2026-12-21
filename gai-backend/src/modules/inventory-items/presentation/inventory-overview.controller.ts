import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiForbiddenResponse,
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
  InventoryOverviewDto,
  InventoryOverviewQueryDto,
} from '../application/dto/inventory-overview.dto';
import { InventoryOverviewService } from '../application/services/inventory-overview.service';

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/** Entrada da aba Inventário: lista de projetos com o andamento do inventário. */
@ApiTags('Inventory Items')
@ApiBearerAuth()
@Controller('inventory-overview')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class InventoryOverviewController {
  constructor(private readonly overview: InventoryOverviewService) {}

  @Get()
  @RequirePermissions('projects:read', 'inventory-items:read')
  @ApiOperation({
    summary:
      'Projetos da organização com itens do contrato, inventariados, % encontrado e escopo',
  })
  @ApiOkResponse({ type: InventoryOverviewDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiValidationErrorResponse()
  list(
    @Query() query: InventoryOverviewQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.overview.list(query, {
      id: req.user!.id,
      systemRoles: req.user!.systemRoles,
      organizationId: req.user!.organizationId,
      permissions: req.user!.permissions,
    });
  }
}
