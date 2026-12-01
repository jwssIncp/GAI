import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { InventoryItemStatus } from '../../../inventory-items/domain/enums/inventory-item-status.enum';
import { ExportJobType } from '../../domain/enums/export-job-type.enum';

/** Filtros da lista de itens (mesmos nomes da listagem). */
export class InventoryItemExportFiltersDto {
  @ApiPropertyOptional({ enum: InventoryItemStatus })
  @IsOptional()
  @IsEnum(InventoryItemStatus)
  status?: InventoryItemStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  old_plate?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  new_plate?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  unit_text?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address_text?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location_text?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  brand?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  model?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  source?: string;

  @ApiPropertyOptional({ description: 'Técnico; 0 = sem técnico' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  created_by_id?: number;
}

export class CreateExportJobDto {
  @ApiProperty({ enum: ExportJobType })
  @IsEnum(ExportJobType)
  type!: ExportJobType;

  @ApiPropertyOptional({
    type: InventoryItemExportFiltersDto,
    description:
      'Só para inventory_items_xlsx e inventory_items_valuation_xlsx: exporta só os itens que a lista filtrada mostra.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InventoryItemExportFiltersDto)
  item_filters?: InventoryItemExportFiltersDto;
}
