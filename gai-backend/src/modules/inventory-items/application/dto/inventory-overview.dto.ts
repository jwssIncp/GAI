import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const INVENTORY_OVERVIEW_SITUATIONS = [
  'in_progress',
  'start_field',
  'open',
  'finished',
  'cancelled',
] as const;
export type InventoryOverviewSituation =
  (typeof INVENTORY_OVERVIEW_SITUATIONS)[number];

export class InventoryOverviewQueryDto {
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page_size = 20;
  @ApiPropertyOptional({ description: 'Projeto, código, segmento, UF ou ano' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
  @ApiPropertyOptional({ description: 'Só projetos em aberto' })
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) =>
      value === true || value === 'true' || value === '1',
  )
  @IsBoolean()
  open_only?: boolean;
  @ApiPropertyOptional({ description: 'Somente administrador da plataforma' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  organization_id?: number;
}

export class InventoryOverviewItemDto {
  @ApiProperty() project_id!: number;
  @ApiProperty() project_name!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  project_code!: string | null;
  @ApiProperty() project_status!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  segment!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) state!: string | null;
  @ApiPropertyOptional({ type: 'integer', nullable: true })
  year!: number | null;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    description: 'Itens do contrato; nulo sem contracts:read',
  })
  contract_items!: number | null;
  @ApiProperty({ type: 'integer', description: 'Itens localizados em campo' })
  inventoried_items!: number;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Inventariados ÷ itens do contrato × 100 (1 casa)',
  })
  found_pct!: string | null;
  @ApiPropertyOptional({
    type: [String],
    nullable: true,
    description: 'Serviços contratados; nulo sem contracts:read',
  })
  services!: string[] | null;
  @ApiProperty({ enum: INVENTORY_OVERVIEW_SITUATIONS })
  situation!: InventoryOverviewSituation;
  @ApiPropertyOptional({ type: String, nullable: true })
  finished_at!: string | null;
}

export class InventoryOverviewDto {
  @ApiProperty({ type: [InventoryOverviewItemDto] })
  items!: InventoryOverviewItemDto[];
  @ApiProperty() page!: number;
  @ApiProperty() page_size!: number;
  @ApiProperty() total!: number;
  @ApiProperty() total_pages!: number;
  @ApiProperty({ description: 'Projetos em aberto entre os filtrados' })
  open!: number;
}
