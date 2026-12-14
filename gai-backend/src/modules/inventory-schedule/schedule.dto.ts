import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_ROWS, SCHEDULE_STATUSES } from './schedule.policy';
import type { ScheduleStatus } from './schedule.policy';

export class ScheduleRevisionDto {
  @ApiProperty() @IsInt() @Min(1) revision!: number;
}
export class ScheduleRowUpdateDto {
  @ApiProperty() @IsInt() @Min(1) revision!: number;
  /** Campos alterados (client_code, company, address, state, city, expected_quantity, …). */
  @ApiProperty({ type: Object }) @IsObject() values!: Record<string, unknown>;
}
export class ScheduleNewRowDto {
  /** Só para desfazer uma remoção: devolve a linha com o mesmo Código Investor. */
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) code?: number;
  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  values?: Record<string, unknown>;
}
export class ScheduleAddRowsDto {
  @ApiProperty({ type: [ScheduleNewRowDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => ScheduleNewRowDto)
  rows!: ScheduleNewRowDto[];
  /** Posição (0 = topo) em que as linhas entram; sem ela, vão para o fim. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ROWS)
  position?: number;
}
export class ScheduleRowRefDto {
  @ApiProperty() @IsInt() @Min(1) id!: number;
  @ApiProperty() @IsInt() @Min(1) revision!: number;
}
export class ScheduleBulkDto {
  @ApiProperty({ enum: ['status', 'clear'] })
  @IsIn(['status', 'clear'])
  action!: 'status' | 'clear';
  @ApiPropertyOptional({ enum: SCHEDULE_STATUSES })
  @IsOptional()
  @IsIn(SCHEDULE_STATUSES)
  status?: ScheduleStatus;
  @ApiProperty({ type: [ScheduleRowRefDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => ScheduleRowRefDto)
  rows!: ScheduleRowRefDto[];
}
export class ScheduleOrderDto {
  @ApiProperty() @IsInt() @Min(1) revision!: number;
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMaxSize(MAX_ROWS)
  @IsInt({ each: true })
  row_ids!: number[];
}
/** Revisão da linha a remover. */
export class ScheduleDeleteQuery {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) revision!: number;
}
export class ScheduleHistoryQuery {
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page_size = 50;
}
