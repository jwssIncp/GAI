import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ExpectedVersionField } from '../../../../common/validation/expected-version';
import { JsonRecord } from '../../domain/entities/inventory-item';
import { InventoryItemStatus } from '../../domain/enums/inventory-item-status.enum';

/**
 * Situações que podem ser escolhidas ao cadastrar ou editar um item.
 * Desativar tem rota e permissão próprias; "removido" é definido pela
 * importação. Nenhum dos dois pode chegar pelo formulário.
 */
export const EDITABLE_INVENTORY_ITEM_STATUSES = [
  InventoryItemStatus.PENDING,
  InventoryItemStatus.EVALUATED,
  InventoryItemStatus.DIVERGENT,
  InventoryItemStatus.NOT_FOUND,
  InventoryItemStatus.DUPLICATED,
] as const;

export const MONEY_PATTERN = /^\d{1,13}(\.\d{1,2})?$/;

export class InventoryItemFieldsDto {
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  external_item_id?: string | null;

  @ApiPropertyOptional({ maxLength: 50, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  sequence?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  old_plate?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  old_plate_2?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  new_plate?: string | null;

  @ApiPropertyOptional({ maxLength: 255, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  unit_text?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  address_text?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  location_text?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  serial_number?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  capacity?: string | null;

  @ApiPropertyOptional({ minimum: 1900, maximum: 2100, nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  year?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional({ maxLength: 50, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  source?: string | null;

  @ApiPropertyOptional({ pattern: MONEY_PATTERN.source, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  used_value?: string | null;

  @ApiPropertyOptional({ pattern: MONEY_PATTERN.source, nullable: true })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN)
  new_value?: string | null;

  @ApiPropertyOptional({ enum: EDITABLE_INVENTORY_ITEM_STATUSES })
  @IsOptional()
  @IsIn(EDITABLE_INVENTORY_ITEM_STATUSES, {
    message: 'Situação inválida. Para desativar o item, use a ação Desativar.',
  })
  status?: InventoryItemStatus;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  metadata?: JsonRecord | null;
}

export class CreateInventoryItemDto extends InventoryItemFieldsDto {}

export class UpdateInventoryItemDto extends InventoryItemFieldsDto {
  @ExpectedVersionField()
  expected_updated_at?: string;
}
