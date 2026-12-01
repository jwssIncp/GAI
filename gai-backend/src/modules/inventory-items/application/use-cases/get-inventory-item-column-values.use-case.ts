import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../../projects/domain/ports/project.repository.port';
import { InventoryItemEntity } from '../../infrastructure/persistence/inventory-item.entity';
import {
  INVENTORY_ITEM_COLUMN_FILTERS,
  type InventoryItemColumnFilter,
} from '../../infrastructure/persistence/inventory-item-filters';
import {
  InventoryItemActorContext,
  InventoryItemScopeService,
} from '../services/inventory-item-scope.service';
import { PlateReportService } from '../services/plate-report.service';

const MAX_VALUES = 500;

export type ColumnValue = {
  /** Valor a mandar no filtro (null = célula vazia). */
  value: string | null;
  label: string;
  count: number;
};

/**
 * Valores distintos de uma coluna dos itens do projeto, com a quantidade de
 * itens de cada um (filtro por coluna da lista, como no sistema anterior).
 * `technician` agrupa pelo usuário que registrou o item.
 */
@Injectable()
export class GetInventoryItemColumnValuesUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly projects: ProjectRepository,
    private readonly scope: InventoryItemScopeService,
    private readonly plates: PlateReportService,
    private readonly db: DataSource,
  ) {}

  async execute(
    projectId: number,
    column: string,
    actor: InventoryItemActorContext,
  ): Promise<{ column: string; values: ColumnValue[]; truncated: boolean }> {
    const project = await this.projects.findById(projectId);
    if (!project)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    this.scope.assertCanAccessOrganization(actor, project.organizationId);
    const property =
      column === 'technician'
        ? 'createdById'
        : INVENTORY_ITEM_COLUMN_FILTERS[column as InventoryItemColumnFilter];
    if (!property)
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Coluna sem filtro por valor.',
      });
    const rows = await this.db
      .getRepository(InventoryItemEntity)
      .createQueryBuilder('item')
      .withDeleted()
      .select(`item.${property}`, 'value')
      .addSelect('COUNT(*)', 'count')
      .where('item.projectId = :projectId', { projectId })
      .andWhere('item.organizationId = :organizationId', {
        organizationId: project.organizationId,
      })
      .groupBy(`item.${property}`)
      .orderBy(`item.${property}`, 'ASC')
      .limit(MAX_VALUES + 1)
      .getRawMany<{ value: string | number | null; count: string | number }>();
    const truncated = rows.length > MAX_VALUES;
    const kept = rows.slice(0, MAX_VALUES);
    if (column !== 'technician') {
      // '' e null são a mesma "célula vazia".
      const values = new Map<string | null, number>();
      for (const row of kept) {
        const key =
          row.value === null || row.value === '' ? null : String(row.value);
        values.set(key, (values.get(key) ?? 0) + Number(row.count));
      }
      return {
        column,
        truncated,
        values: [...values.entries()].map(([value, count]) => ({
          value,
          label: value ?? '(vazio)',
          count,
        })),
      };
    }
    const technicians = await this.plates.technicians(
      project.organizationId,
      kept
        .filter((row) => row.value !== null)
        .map(
          (row) => ({ createdById: Number(row.value) }) as InventoryItemEntity,
        ),
    );
    return {
      column,
      truncated,
      values: kept
        .map((row) => {
          const id = row.value === null ? null : Number(row.value);
          return {
            value: id === null ? '0' : String(id),
            label:
              id === null
                ? 'Escritório / importação'
                : (technicians.get(id)?.name ?? 'Usuário removido'),
            count: Number(row.count),
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    };
  }
}
