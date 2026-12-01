import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { normalizeCatalogDescription } from '../../../catalog-assets/domain/normalize-catalog-description';
import { CatalogAssetStatus } from '../../../catalog-assets/domain/enums/catalog-asset-status.enum';
import { CatalogAssetEntity } from '../../../catalog-assets/infrastructure/persistence/catalog-asset.entity';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../../projects/domain/ports/project.repository.port';
import {
  INVENTORY_ITEM_REPOSITORY,
  type InventoryItemRepository,
} from '../../domain/ports/inventory-item.repository.port';
import {
  InventoryItemListResponseDto,
  InventoryItemResponseDto,
} from '../dto/inventory-item-response.dto';
import { ListInventoryItemsQueryDto } from '../dto/list-inventory-items-query.dto';
import {
  InventoryItemActorContext,
  InventoryItemScopeService,
} from '../services/inventory-item-scope.service';

@Injectable()
export class ListInventoryItemsUseCase {
  constructor(
    @Inject(INVENTORY_ITEM_REPOSITORY)
    private readonly repository: InventoryItemRepository,
    @Inject(PROJECT_REPOSITORY)
    private readonly projects: ProjectRepository,
    private readonly scope: InventoryItemScopeService,
    private readonly db: DataSource,
  ) {}

  async execute(
    query: ListInventoryItemsQueryDto,
    actor: InventoryItemActorContext,
    forcedProjectId?: number,
  ): Promise<InventoryItemListResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.page_size ?? 20;
    const projectId = forcedProjectId ?? query.project_id;
    let organizationId = this.scope.resolveOrganizationFilter(
      actor,
      query.organization_id,
    );

    if (projectId !== undefined) {
      const project = await this.projects.findById(projectId);
      if (!project) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Projeto não encontrado.',
        });
      }
      this.scope.assertCanAccessOrganization(actor, project.organizationId);
      organizationId = project.organizationId;
    }

    const { items, total } = await this.repository.list({
      page,
      pageSize,
      organizationId,
      projectId,
      status: query.status,
      oldPlate: this.scope.normalizePlate(query.old_plate) ?? undefined,
      newPlate: this.scope.normalizePlate(query.new_plate) ?? undefined,
      description: query.description,
      search: query.search,
      columns: {
        unit_text: query.unit_text,
        address_text: query.address_text,
        location_text: query.location_text,
        brand: query.brand,
        model: query.model,
        source: query.source,
      },
      createdById: query.created_by_id,
    });

    const responses = items.map((item) =>
      InventoryItemResponseDto.fromDomain(item),
    );
    if (projectId !== undefined && organizationId !== undefined)
      await this.markCatalog(organizationId, responses);
    return {
      items: responses,
      page,
      page_size: pageSize,
      total_items: total,
      total_pages: total === 0 ? 0 : Math.ceil(total / pageSize),
    };
  }

  /**
   * Marca se a descrição do item está no catálogo ativo da organização. Fica
   * nulo quando a organização não tem catálogo, para não acusar todos os itens.
   */
  private async markCatalog(
    organizationId: number,
    items: InventoryItemResponseDto[],
  ): Promise<void> {
    const repo = this.db.getRepository(CatalogAssetEntity);
    const active = { organizationId, status: CatalogAssetStatus.ACTIVE };
    if (!(await repo.exists({ where: active }))) return;
    const wanted = [
      ...new Set(
        items
          .map((item) => item.description)
          .filter((d): d is string => !!d)
          .map(normalizeCatalogDescription),
      ),
    ];
    const found = new Set(
      wanted.length
        ? (
            await repo.find({
              where: { ...active, descriptionNormalized: In(wanted) },
              select: { descriptionNormalized: true },
            })
          ).map((row) => row.descriptionNormalized)
        : [],
    );
    for (const item of items)
      item.in_catalog = item.description
        ? found.has(normalizeCatalogDescription(item.description))
        : false;
  }
}
