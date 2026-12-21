import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import type { Request } from 'express';
import {
  AuthenticatedUser,
  SessionAuthGuard,
} from '../auth/presentation/guards/session-auth.guard';
import { PermissionsGuard } from '../auth/presentation/guards/permissions.guard';
import { RequirePermissions } from '../auth/presentation/decorators/require-permissions.decorator';
import { ContractService } from './contract.service';

/** Chave de comparação: sem acento, sem espaço sobrando, sem diferença de caixa. */
function segmentKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleUpperCase('pt-BR');
}

/**
 * Segmentos já usados nos contratos, um por grafia: "Saúde", "SAUDE" e "saúde"
 * viram uma sugestão só, com a grafia mais usada (no empate, a acentuada).
 * Não altera os contratos; só orienta quem digita.
 */
export function segmentSuggestions(
  values: ReadonlyArray<string | null | undefined>,
): string[] {
  const groups = new Map<string, Map<string, number>>();
  for (const raw of values) {
    const value =
      typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
    if (!value) continue;
    const key = segmentKey(value);
    const spellings = groups.get(key) ?? new Map<string, number>();
    spellings.set(value, (spellings.get(value) ?? 0) + 1);
    groups.set(key, spellings);
  }
  const accents = (value: string) =>
    [...value].filter((c) => c.normalize('NFD').length > 1).length;
  return [...groups.values()]
    .map(
      (spellings) =>
        [...spellings.entries()].sort(
          ([a, countA], [b, countB]) =>
            countB - countA ||
            accents(b) - accents(a) ||
            a.localeCompare(b, 'pt-BR'),
        )[0][0],
    )
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export class ContractOptionsQueryDto {
  @ApiPropertyOptional({
    description: 'Obrigatório só para o administrador da plataforma.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  organization_id?: number;
}

@Controller('contracts')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class ContractOptionsController {
  constructor(private readonly service: ContractService) {}

  /** Segmentos já usados nos contratos da organização, para sugerir ao digitar. */
  @Get('segment-options')
  @RequirePermissions('contracts:read')
  async segmentOptions(
    @Query() query: ContractOptionsQueryDto,
    @Req() req: Request,
  ) {
    const actor = (req as Request & { user: AuthenticatedUser }).user;
    return {
      segments: segmentSuggestions(
        await this.service.segments(actor, query.organization_id),
      ),
    };
  }
}
