import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { InventoryItemStatus } from '../../domain/enums/inventory-item-status.enum';

/** Lista fechada de campos que a edição em massa pode alterar. */
export const BULK_UPDATE_FIELDS = [
  'unit_text',
  'address_text',
  'location_text',
  'description',
  'brand',
  'model',
  'capacity',
  'source',
  'notes',
  'status',
] as const;
export type BulkUpdateField = (typeof BULK_UPDATE_FIELDS)[number];

export class BulkUpdateFiltersDto {
  @IsOptional() @IsString() @MaxLength(255) search?: string;
  @IsOptional() @IsEnum(InventoryItemStatus) status?: InventoryItemStatus;
  @IsOptional() @IsString() @MaxLength(100) old_plate?: string;
  @IsOptional() @IsString() @MaxLength(100) new_plate?: string;
  @IsOptional() @IsString() @MaxLength(255) description?: string;
  @IsOptional() @IsString() @MaxLength(255) unit_text?: string;
  @IsOptional() @IsString() @MaxLength(255) address_text?: string;
  @IsOptional() @IsString() @MaxLength(255) location_text?: string;
  @IsOptional() @IsString() @MaxLength(255) brand?: string;
  @IsOptional() @IsString() @MaxLength(255) model?: string;
  @IsOptional() @IsString() @MaxLength(255) source?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) created_by_id?: number;
}

export class BulkUpdateSelectionDto {
  @ApiProperty({ enum: ['ids', 'filters'] })
  @IsIn(['ids', 'filters'])
  kind!: 'ids' | 'filters';

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids?: number[];

  @ApiPropertyOptional({ type: BulkUpdateFiltersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BulkUpdateFiltersDto)
  filters?: BulkUpdateFiltersDto;

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  exclude_ids?: number[];
}

export class BulkUpdateInventoryItemsDto {
  @ApiProperty({ type: BulkUpdateSelectionDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => BulkUpdateSelectionDto)
  selection!: BulkUpdateSelectionDto;

  @ApiProperty({ enum: BULK_UPDATE_FIELDS })
  @IsIn(BULK_UPDATE_FIELDS, {
    message: 'Campo não pode ser alterado em massa.',
  })
  field!: BulkUpdateField;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Novo valor; vazio ou nulo apaga (exceto descrição e situação).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  value?: string | null;

  @ApiProperty({
    description: 'true = só conta os itens que mudam, sem gravar.',
  })
  @IsBoolean()
  preview!: boolean;

  @ApiPropertyOptional({
    description: 'Na confirmação: o número devolvido pela prévia.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expected_count?: number;
}
