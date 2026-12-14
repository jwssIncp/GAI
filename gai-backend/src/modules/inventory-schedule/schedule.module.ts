import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { INVENTORY_SCHEDULE_ENTITIES } from './schedule.entity';
import { ScheduleService } from './schedule.service';
import { ScheduleController } from './schedule.controller';

/** Cronograma do Inventário: uma linha por unidade do cliente, com situação e datas. */
@Module({
  imports: [
    AuthModule,
    ProjectsModule,
    TypeOrmModule.forFeature(INVENTORY_SCHEDULE_ENTITIES),
  ],
  controllers: [ScheduleController],
  providers: [ScheduleService],
})
export class InventoryScheduleModule {}
