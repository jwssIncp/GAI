import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/presentation/guards/session-auth.guard';
import { PlateReportService } from '../inventory-items/application/services/plate-report.service';
import { InventoryItemScopeService } from '../inventory-items/application/services/inventory-item-scope.service';
import {
  MobilePlateCheckQueryDto,
  MobilePlateReportQueryDto,
} from './dto/mobile-operations.dto';
import { MobileAccessService } from './mobile-access.service';

/**
 * Read-only plate diagnostics for the app (legacy "Pendências" and
 * check_duplicate). Only live items of an authorized project count; plates use
 * the same normalization as the rest of the GAI (uppercase, [A-Z0-9]).
 */
@Injectable()
export class MobilePlatesService {
  constructor(
    private readonly access: MobileAccessService,
    private readonly scope: InventoryItemScopeService,
    private readonly plates: PlateReportService,
  ) {}

  async check(
    actor: AuthenticatedUser,
    projectId: number,
    query: MobilePlateCheckQueryDto,
  ) {
    await this.access.assertProject(actor, projectId, false);
    const plate = this.scope.normalizePlate(query.plate);
    if (!plate)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Informe uma placa com letras ou números.',
      });
    const kind = query.kind ?? 'any';
    const qb = this.plates.live(projectId);
    if (kind === 'new') qb.andWhere('item.newPlate = :plate', { plate });
    else if (kind === 'old')
      qb.andWhere('(item.oldPlate = :plate OR item.oldPlate2 = :plate)', {
        plate,
      });
    else
      qb.andWhere(
        '(item.newPlate = :plate OR item.oldPlate = :plate OR item.oldPlate2 = :plate)',
        { plate },
      );
    if (query.exclude_external_id)
      qb.andWhere(
        '(item.externalItemId IS NULL OR item.externalItemId <> :exclude)',
        {
          exclude: query.exclude_external_id,
        },
      );
    const rows = await qb.orderBy('item.id', 'ASC').take(20).getMany();
    const technicians = await this.plates.technicians(
      actor.organizationId,
      rows,
    );
    return {
      plate,
      kind,
      exists: rows.length > 0,
      matches: rows.map((row) => ({
        ...this.plates.view(row, technicians),
        matched_fields: [
          row.newPlate === plate ? 'new_plate' : null,
          row.oldPlate === plate ? 'old_plate' : null,
          row.oldPlate2 === plate ? 'old_plate_2' : null,
        ].filter(Boolean),
      })),
    };
  }

  async report(
    actor: AuthenticatedUser,
    projectId: number,
    query: MobilePlateReportQueryDto,
  ) {
    await this.access.assertProject(actor, projectId, false);
    return this.plates.report(actor.organizationId, projectId, query);
  }
}
