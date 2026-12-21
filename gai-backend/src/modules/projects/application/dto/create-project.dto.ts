import { ProjectRegistrationFieldsDto } from './project-registration-fields.dto';
import { IsProjectJson } from './project-json.validator';
import { IsCivilDate } from '../../../../common/validation/civil-date';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import { JsonRecord } from '../../domain/entities/project';

const trimString = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimOptionalString = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

const normalizeOptionalDate = (value: unknown): unknown =>
  value === '' ? undefined : value;

/** Unidade da empresa atendida pelo projeto, com a quantidade estimada de itens. */
export class ProjectUnitSelectionDto {
  @ApiProperty({ type: 'integer', format: 'int64' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  company_unit_id!: number;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  estimated_assets?: number | null;
}

export class CreateProjectDto extends ProjectRegistrationFieldsDto {
  @ApiPropertyOptional({
    type: 'integer',
    format: 'int64',
    description:
      'Platform admin only; otherwise derived from authenticated context',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  organization_id?: number;

  @ApiProperty({ type: 'integer', format: 'int64' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  company_id!: number;

  @ApiProperty({ minLength: 2, maxLength: 255 })
  @Transform((params: TransformFnParams) => trimString(params.value as unknown))
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 5000 })
  @Transform((params: TransformFnParams) =>
    trimOptionalString(params.value as unknown),
  )
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true })
  @Transform((params: TransformFnParams) =>
    normalizeOptionalDate(params.value as unknown),
  )
  @IsOptional()
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start_date?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true })
  @Transform((params: TransformFnParams) =>
    normalizeOptionalDate(params.value as unknown),
  )
  @IsOptional()
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  end_date?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  @IsProjectJson()
  settings?: JsonRecord | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  @IsProjectJson()
  metadata?: JsonRecord | null;

  @ApiPropertyOptional({
    type: [ProjectUnitSelectionDto],
    description:
      'Unidades da empresa atendidas pelo projeto, com a quantidade de itens, vinculadas na mesma gravação (exige project-units:assign).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique((unit: ProjectUnitSelectionDto) => unit?.company_unit_id)
  @ValidateNested({ each: true })
  @Type(() => ProjectUnitSelectionDto)
  units?: ProjectUnitSelectionDto[];
}
