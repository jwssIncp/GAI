import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { FIELD_ENTITIES } from './field.entity';
import { FieldService } from './field.service';
import { FieldOverviewService } from './field-overview.service';
import {
  FieldController,
  FieldHighlightController,
  FieldOverviewController,
  FieldTemplatesController,
} from './field.controller';
@Module({
  imports: [
    AuthModule,
    ProjectsModule,
    TypeOrmModule.forFeature(FIELD_ENTITIES),
  ],
  controllers: [
    FieldOverviewController,
    FieldHighlightController,
    FieldController,
    FieldTemplatesController,
  ],
  providers: [FieldService, FieldOverviewService],
})
export class FieldCoordinationModule {}
