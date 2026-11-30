import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../../projects/domain/ports/project.repository.port';
import { PlateReportQueryDto } from '../dto/plate-report-query.dto';
import {
  InventoryItemActorContext,
  InventoryItemScopeService,
} from '../services/inventory-item-scope.service';
import { PlateReportService } from '../services/plate-report.service';

/** Pendências de placa do projeto na web (mesmo relatório do app). */
@Injectable()
export class GetPlateReportUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly projects: ProjectRepository,
    private readonly scope: InventoryItemScopeService,
    private readonly plates: PlateReportService,
  ) {}

  async execute(
    projectId: number,
    query: PlateReportQueryDto,
    actor: InventoryItemActorContext,
  ) {
    const project = await this.projects.findById(projectId);
    if (!project)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    this.scope.assertCanAccessOrganization(actor, project.organizationId);
    return this.plates.report(project.organizationId, projectId, query);
  }
}
