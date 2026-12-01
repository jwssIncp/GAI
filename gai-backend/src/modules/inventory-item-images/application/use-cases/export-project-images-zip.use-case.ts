import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Zip, ZipPassThrough } from 'fflate';
import { DataSource, In } from 'typeorm';
import {
  STORAGE_SIGNER,
  type StorageSigner,
} from '../../../../common/storage/storage-signer.port';
import { InventoryItemScopeService } from '../../../inventory-items/application/services/inventory-item-scope.service';
import { InventoryItemEntity } from '../../../inventory-items/infrastructure/persistence/inventory-item.entity';
import {
  applyInventoryItemFilters,
  type InventoryItemFilters,
} from '../../../inventory-items/infrastructure/persistence/inventory-item-filters';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../../projects/domain/ports/project.repository.port';
import { InventoryItemImageAuditOperation } from '../../domain/enums/inventory-item-image-audit-operation.enum';
import { InventoryItemImageStatus } from '../../domain/enums/inventory-item-image-status.enum';
import { InventoryItemImageAuditLogEntity } from '../../infrastructure/persistence/inventory-item-image-audit-log.entity';
import { InventoryItemImageEntity } from '../../infrastructure/persistence/inventory-item-image.entity';
import {
  InventoryItemImageActorContext,
  InventoryItemImageScopeService,
} from '../services/inventory-item-image-scope.service';

/** Máximo de fotos num ZIP (acima disso, filtre a lista). */
export const IMAGES_ZIP_LIMIT = 10_000;

/** Destino do ZIP: write resolve quando o destino aceita mais dados (contrapressão). */
export interface ImagesZipSink {
  write(chunk: Uint8Array): Promise<void>;
  end(): Promise<void>;
}

/**
 * Fotos do projeto em ZIP (download de imagens do sistema anterior). O ZIP é
 * montado enquanto é enviado, lendo uma foto por vez do armazenamento (nada
 * fica guardado nem inteiro na memória). Uma pasta por item ("placa - descrição
 * #id"). Vale para os itens da lista filtrada. Cada foto entra na auditoria.
 */
@Injectable()
export class ExportProjectImagesZipUseCase {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly projects: ProjectRepository,
    @Inject(STORAGE_SIGNER)
    private readonly storage: StorageSigner,
    private readonly itemScope: InventoryItemScopeService,
    private readonly scope: InventoryItemImageScopeService,
    private readonly db: DataSource,
  ) {}

  async prepare(
    projectId: number,
    filters: InventoryItemFilters,
    actor: InventoryItemImageActorContext,
  ) {
    const project = await this.projects.findById(projectId);
    if (!project)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    this.itemScope.assertCanAccessOrganization(actor, project.organizationId);
    const items = await applyInventoryItemFilters(
      this.db
        .getRepository(InventoryItemEntity)
        .createQueryBuilder('item')
        .withDeleted()
        .select([
          'item.id',
          'item.newPlate',
          'item.oldPlate',
          'item.description',
          'item.organizationId',
        ])
        .where('item.projectId = :projectId', { projectId })
        .andWhere('item.organizationId = :organizationId', {
          organizationId: project.organizationId,
        }),
      filters,
    ).getMany();
    const byId = new Map(items.map((item) => [Number(item.id), item]));
    const images = byId.size
      ? await this.imagesOf([...byId.keys()], project.organizationId)
      : [];
    if (!images.length)
      throw new ConflictException({
        code: 'EMPTY_EXPORT',
        message: 'Nenhuma foto nos itens desta lista.',
      });
    if (images.length > IMAGES_ZIP_LIMIT)
      throw new ConflictException({
        code: 'IMAGES_ZIP_TOO_LARGE',
        message: `A lista tem ${images.length} fotos; o máximo por arquivo é ${IMAGES_ZIP_LIMIT}. Filtre a lista (por unidade, por exemplo).`,
      });
    await this.db.getRepository(InventoryItemImageAuditLogEntity).insert(
      images.map((image) => ({
        inventoryItemImageId: image.id,
        organizationId: image.organizationId,
        inventoryItemId: image.inventoryItemId,
        operation: InventoryItemImageAuditOperation.ZIP_DOWNLOAD,
        performedBy: actor.id,
        changes: { zip_download: { before: false, after: true } },
      })),
    );
    return {
      fileName: `fotos-projeto-${projectId}.zip`,
      images: images.length,
      write: (sink: ImagesZipSink) => this.writeZip(images, byId, sink),
    };
  }

  private async imagesOf(itemIds: number[], organizationId: number) {
    const images: InventoryItemImageEntity[] = [];
    // Em blocos, para não montar um IN gigante.
    for (let i = 0; i < itemIds.length; i += 500)
      images.push(
        ...(await this.db.getRepository(InventoryItemImageEntity).find({
          where: {
            inventoryItemId: In(itemIds.slice(i, i + 500)),
            organizationId,
            status: InventoryItemImageStatus.UPLOADED,
          },
          order: { inventoryItemId: 'ASC', id: 'ASC' },
        })),
      );
    return images;
  }

  private async writeZip(
    images: InventoryItemImageEntity[],
    items: Map<number, InventoryItemEntity>,
    sink: ImagesZipSink,
  ) {
    const used = new Set<string>();
    const unique = (path: string) => {
      let candidate = path;
      for (let n = 2; used.has(candidate.toLowerCase()); n++)
        candidate = path.replace(/(\.[^./]+)?$/, ` (${n})$1`);
      used.add(candidate.toLowerCase());
      return candidate;
    };
    const state: { failure: Error | null } = { failure: null };
    const queue: Uint8Array[] = [];
    const zip = new Zip((error, chunk) => {
      if (error) state.failure = error;
      else queue.push(chunk);
    });
    const flush = async () => {
      if (state.failure) throw state.failure;
      while (queue.length) await sink.write(queue.shift()!);
    };
    for (const image of images) {
      const item = items.get(Number(image.inventoryItemId));
      const folder = this.safe(
        [
          item?.newPlate ?? item?.oldPlate ?? 'sem placa',
          item?.description ?? null,
        ]
          .filter(Boolean)
          .join(' - ') + ` #${image.inventoryItemId}`,
      );
      const entry = new ZipPassThrough(
        unique(`${folder}/${this.safe(image.originalName)}`),
      );
      zip.add(entry);
      const parts = await this.storage.openObject({
        bucket: image.bucket,
        path: image.path,
        mimeType: image.mimeType,
        sizeBytes: Number(image.sizeBytes),
        checksum: image.checksum,
        expiresInSeconds: this.scope.presignedUrlTtlSeconds(),
      });
      for await (const part of parts) {
        entry.push(part);
        await flush();
      }
      entry.push(new Uint8Array(0), true);
      await flush();
    }
    zip.end();
    await flush();
    await sink.end();
  }

  private safe(name: string) {
    return (
      name
        .replace(/[\\/:*?"<>|]/g, '-')
        .split('')
        .filter((c) => c.charCodeAt(0) >= 32)
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120) || 'sem-nome'
    );
  }
}
