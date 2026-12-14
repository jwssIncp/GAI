import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { FinanceSettingsModule } from '../finance-settings/finance-settings.module';
import { PREPARATION_ENTITIES } from './preparation.entity';
import { PreparationRepository } from './preparation.repository';
import { PreparationService } from './preparation.service';
import {
  PreparationSummaryController,
  PreparationTemplatesController,
  ProjectPreparationController,
} from './preparation.controller';
@Module({
  imports: [
    AuthModule,
    ProjectsModule,
    FinanceSettingsModule,
    TypeOrmModule.forFeature(PREPARATION_ENTITIES),
  ],
  controllers: [
    PreparationTemplatesController,
    ProjectPreparationController,
    PreparationSummaryController,
  ],
  providers: [PreparationRepository, PreparationService],
})
export class ProjectPreparationModule {}
