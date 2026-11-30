import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExpectedVersionField } from '../../../../common/validation/expected-version';
import { IsCivilDate } from '../../../../common/validation/civil-date';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  Min,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { JsonRecord } from '../../domain/entities/inventory-accounting-item';
import { InventoryAccountingItemStatus } from '../../domain/enums/inventory-accounting-item-status.enum';

const MONEY_PATTERN = /^\d{1,13}(\.\d{1,2})?$/;

/** "Alterar status ▾": aplica (ou limpa, com null) a classificação da sobra contábil em lote. */
export class ClassifyAccountingItemsDto {
  @ApiProperty({ type: [Number], minItems: 1, maxItems: 500 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids!: number[];

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  classification?: string | null;
}

export class UpdateInventoryAccountingItemDto {
  @ExpectedVersionField()
  expected_updated_at?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  serial_number?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  plate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  accounting_account_description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  location?: string | null;

  @ApiPropertyOptional({ format: 'date', nullable: true })
  @IsOptional()
  @IsString()
  @IsCivilDate()
  acquisition_date?: string | null;

  @ApiPropertyOptional({ pattern: MONEY_PATTERN.source, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  acquisition_value?: string | null;

  @ApiPropertyOptional({ pattern: MONEY_PATTERN.source, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  residual_value?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  base_code?: string | null;

  @ApiPropertyOptional({ enum: InventoryAccountingItemStatus })
  @IsOptional()
  @IsEnum(InventoryAccountingItemStatus)
  status?: InventoryAccountingItemStatus;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  investor_code?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  note_1?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  note_2?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  new_inventory_plate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  inventory_description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  inventory_location?: string | null;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  metadata?: JsonRecord | null;
}

export class LinkInventoryItemDto {
  @ApiProperty({ type: 'integer', format: 'int64' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  inventory_item_id!: number;
}
