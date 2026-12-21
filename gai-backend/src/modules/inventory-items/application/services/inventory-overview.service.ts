import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import { hasAllPermissions } from '../../../auth/application/services/permission-access';
import {
  PERMISSION_RESOLVER,
  type PermissionResolver,
} from '../../../auth/domain/ports/permission-resolver.port';
import { ContractEntity } from '../../../contracts/contract.entity';
import { FieldChecklist } from '../../../field-coordination/field.entity';
import {
  ProjectScopeService,
  type ProjectActorContext,
} from '../../../projects/application/services/project-scope.service';
import { ProjectStatus } from '../../../projects/domain/enums/project-status.enum';
import { ProjectEntity } from '../../../projects/infrastructure/persistence/project.entity';
import { InventoryItemStatus } from '../../domain/enums/inventory-item-status.enum';
import { InventoryItemEntity } from '../../infrastructure/persistence/inventory-item.entity';
import type {
  InventoryOverviewDto,
  InventoryOverviewQueryDto,
  InventoryOverviewSituation,
} from '../dto/inventory-overview.dto';

/** Mesma regra do Resumo: não encontrados, duplicados e fora da base não contam. */
const NOT_LOCATED = [
  InventoryItemStatus.NOT_FOUND,
  InventoryItemStatus.DUPLICATED,
  InventoryItemStatus.REMOVED,
  InventoryItemStatus.INACTIVE,
];
const CLOSED = [ProjectStatus.FINISHED, ProjectStatus.CANCELLED];
/** Ordem da lista do sistema anterior: verde, amarelo, em aberto e, por fim, encerrados. */
const RANK: Record<InventoryOverviewSituation, number> = {
  in_progress: 0,
  start_field: 1,
  open: 2,
  finished: 3,
  cancelled: 3,
};

function searchKey(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
function civil(value: Date | string | null | undefined) {
  if (!value) return null;
  return (value instanceof Date ? value.toISOString() : String(value)).slice(
    0,
    10,
  );
}

/**
 * Entrada da aba Inventário (lista "Projetos" do sistema anterior): todos os projetos da
 * organização com itens do contrato, itens inventariados, % encontrado e escopo, e a cor
 * pela situação. A cor é calculada (não há marcação manual): verde com itens já
 * inventariados, amarelo sem itens e com o check list de campo ainda não 100%, branco em
 * aberto e cinza encerrado. Dados de contrato e de campo só com a permissão do módulo.
 */
@Injectable()
export class InventoryOverviewService {
  constructor(
    private readonly db: DataSource,
    private readonly scope: ProjectScopeService,
    @Inject(PERMISSION_RESOLVER)
    private readonly permissions: PermissionResolver,
  ) {}

  async list(
    query: InventoryOverviewQueryDto,
    actor: ProjectActorContext,
  ): Promise<InventoryOverviewDto> {
    const page = { page: query.page, page_size: query.page_size };
    const organizationId = this.scope.resolveOrganizationFilter(
      actor,
      query.organization_id,
    );
    if (!organizationId)
      return { items: [], ...page, total: 0, total_pages: 0, open: 0 };
    const [canContracts, canField] = await Promise.all([
      hasAllPermissions(actor, ['contracts:read'], this.permissions),
      hasAllPermissions(actor, ['field-coordination:read'], this.permissions),
    ]);
    const projects = await this.db.getRepository(ProjectEntity).find({
      select: {
        id: true,
        name: true,
        code: true,
        status: true,
        startDate: true,
        finishedAt: true,
        createdAt: true,
      },
      where: { organizationId },
    });
    const ids = projects.map((project) => project.id);
    const [contracts, located, checklists] = ids.length
      ? await Promise.all([
          canContracts
            ? this.db.getRepository(ContractEntity).find({
                select: { id: true, projectId: true, data: true },
                where: { organizationId, projectId: In(ids) },
                order: { id: 'ASC' },
              })
            : Promise.resolve([]),
          this.db
            .getRepository(InventoryItemEntity)
            .createQueryBuilder('item')
            .select('item.project_id', 'projectId')
            .addSelect('COUNT(*)', 'total')
            .where('item.organization_id = :organizationId', { organizationId })
            .andWhere('item.project_id IN (:...ids)', { ids })
            .andWhere('item.status NOT IN (:...out)', { out: NOT_LOCATED })
            .groupBy('item.project_id')
            .getRawMany<{ projectId: string; total: string }>(),
          canField
            ? this.db.getRepository(FieldChecklist).find({
                select: { id: true, projectId: true, status: true },
                where: {
                  organizationId,
                  projectId: In(ids),
                  status: Not('archived'),
                },
                order: { id: 'DESC' },
              })
            : Promise.resolve([]),
        ])
      : [[], [], []];

    const locatedOf = new Map(
      located.map((row) => [Number(row.projectId), Number(row.total)]),
    );
    const checklistOf = new Map<number, FieldChecklist>();
    for (const row of checklists)
      if (!checklistOf.has(row.projectId)) checklistOf.set(row.projectId, row);
    const liveOf = new Map<number, ContractEntity['data'][]>();
    for (const row of contracts) {
      if (['cancelled', 'archived'].includes(row.data.status)) continue;
      liveOf.set(row.projectId, [
        ...(liveOf.get(row.projectId) ?? []),
        row.data,
      ]);
    }

    const rows = projects.map((project) => {
      const live = liveOf.get(project.id) ?? [];
      const main = live[0];
      const contractItems = canContracts
        ? live.reduce((sum, data) => sum + (data.estimated_assets ?? 0), 0) ||
          null
        : null;
      const inventoried = locatedOf.get(project.id) ?? 0;
      const checklist = checklistOf.get(project.id);
      const situation: InventoryOverviewSituation =
        project.status === ProjectStatus.FINISHED
          ? 'finished'
          : project.status === ProjectStatus.CANCELLED
            ? 'cancelled'
            : inventoried > 0
              ? 'in_progress'
              : canField && checklist?.status !== 'completed'
                ? 'start_field'
                : 'open';
      return {
        project,
        situation,
        contractedOn: main?.contracted_on ?? null,
        item: {
          project_id: project.id,
          project_name: project.name,
          project_code: project.code,
          project_status: project.status,
          segment: main?.segment ?? null,
          state: main?.state ?? null,
          year:
            main?.year ??
            (project.startDate
              ? Number(civil(project.startDate)!.slice(0, 4))
              : null),
          contract_items: contractItems,
          inventoried_items: inventoried,
          found_pct:
            contractItems && inventoried
              ? ((inventoried / contractItems) * 100).toFixed(1)
              : null,
          services: canContracts
            ? [...new Set(live.flatMap((data) => data.services ?? []))]
            : null,
          situation,
          finished_at: civil(project.finishedAt),
        },
      };
    });

    const term = query.search ? searchKey(query.search) : '';
    const filtered = rows.filter((row) => {
      if (query.open_only && CLOSED.includes(row.project.status)) return false;
      if (!term) return true;
      return searchKey(
        [
          row.item.project_name,
          row.item.project_code ?? '',
          row.item.segment ?? '',
          row.item.state ?? '',
          String(row.item.year ?? ''),
        ].join(' '),
      ).includes(term);
    });
    // Em aberto pela data do contrato (mais recente primeiro); encerrados pela conclusão.
    filtered.sort(
      (a, b) =>
        RANK[a.situation] - RANK[b.situation] ||
        (RANK[a.situation] === 3
          ? String(b.item.finished_at ?? '').localeCompare(
              String(a.item.finished_at ?? ''),
            )
          : String(b.contractedOn ?? '').localeCompare(
              String(a.contractedOn ?? ''),
            )) ||
        a.item.project_name.localeCompare(b.item.project_name, 'pt-BR'),
    );
    const start = (query.page - 1) * query.page_size;
    return {
      items: filtered
        .slice(start, start + query.page_size)
        .map((row) => row.item),
      ...page,
      total: filtered.length,
      total_pages: Math.ceil(filtered.length / query.page_size),
      open: filtered.filter((row) => !CLOSED.includes(row.project.status))
        .length,
    };
  }
}
