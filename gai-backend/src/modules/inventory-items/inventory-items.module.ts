import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { InventoryItemScopeService } from './application/services/inventory-item-scope.service';
import { PlateReportService } from './application/services/plate-report.service';
import { GetPlateReportUseCase } from './application/use-cases/get-plate-report.use-case';
import { BulkUpdateInventoryItemsUseCase } from './application/use-cases/bulk-update-inventory-items.use-case';
import { GetInventoryItemColumnValuesUseCase } from './application/use-cases/get-inventory-item-column-values.use-case';
import { GetInventoryItemHistoryUseCase } from './application/use-cases/get-inventory-item-history.use-case';
import { CreateInventoryItemUseCase } from './application/use-cases/create-inventory-item.use-case';
import { GetInventoryItemUseCase } from './application/use-cases/get-inventory-item.use-case';
import { ListInventoryItemsUseCase } from './application/use-cases/list-inventory-items.use-case';
import { UpdateInventoryItemStatusUseCase } from './application/use-cases/update-inventory-item-status.use-case';
import { UpdateInventoryItemUseCase } from './application/use-cases/update-inventory-item.use-case';
import { INVENTORY_ITEM_REPOSITORY } from './domain/ports/inventory-item.repository.port';
import { InventoryItemAuditLogEntity } from './infrastructure/persistence/inventory-item-audit-log.entity';
import { InventoryItemEntity } from './infrastructure/persistence/inventory-item.entity';
import { TypeOrmInventoryItemRepository } from './infrastructure/persistence/typeorm-inventory-item.repository';
import { InventoryItemSyncCounterEntity } from './infrastructure/persistence/inventory-item-sync-counter.entity';
import { InventoryItemSyncSubscriber } from './infrastructure/persistence/inventory-item-sync';
import { InventoryItemsController } from './presentation/inventory-items.controller';
import { InventoryOverviewController } from './presentation/inventory-overview.controller';
import { InventoryOverviewService } from './application/services/inventory-overview.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      InventoryItemEntity,
      InventoryItemAuditLogEntity,
      InventoryItemSyncCounterEntity,
    ]),
    AuthModule,
    ProjectsModule,
  ],
  controllers: [InventoryItemsController, InventoryOverviewController],
  providers: [
    InventoryItemScopeService,
    InventoryOverviewService,
    PlateReportService,
    GetPlateReportUseCase,
    GetInventoryItemHistoryUseCase,
    GetInventoryItemColumnValuesUseCase,
    BulkUpdateInventoryItemsUseCase,
    InventoryItemSyncSubscriber,
    CreateInventoryItemUseCase,
    ListInventoryItemsUseCase,
    GetInventoryItemUseCase,
    UpdateInventoryItemUseCase,
    UpdateInventoryItemStatusUseCase,
    {
      provide: INVENTORY_ITEM_REPOSITORY,
      useClass: TypeOrmInventoryItemRepository,
    },
  ],
  exports: [
    INVENTORY_ITEM_REPOSITORY,
    InventoryItemScopeService,
    PlateReportService,
    TypeOrmModule,
  ],
})
export class InventoryItemsModule {}
