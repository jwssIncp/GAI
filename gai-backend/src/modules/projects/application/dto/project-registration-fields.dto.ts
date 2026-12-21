import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ProjectType } from '../../domain/enums/project-type.enum';
import { ProjectOpenReason } from '../../domain/enums/project-open-reason.enum';

export class ProjectRegistrationFieldsDto {
  // O código do projeto é sempre gerado pelo sistema (único por organização) e não
  // é aceito na criação nem na edição.
  @ApiPropertyOptional({ enum: ProjectType, nullable: true })
  @IsOptional()
  @IsEnum(ProjectType)
  project_type?: ProjectType | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  responsible_user_id?: number | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  planning_responsible_user_id?: number | null;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  planning_notes?: string | null;

  /** Motivo de o projeto seguir em aberto ("Motivo (se em aberto)"). */
  @ApiPropertyOptional({ enum: ProjectOpenReason, nullable: true })
  @IsOptional()
  @IsIn(Object.values(ProjectOpenReason))
  open_reason?: ProjectOpenReason | null;
}
