import { applyDecorators, ConflictException } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional } from 'class-validator';

/** Campo `expected_updated_at` dos DTOs de edição. */
export function ExpectedVersionField(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      format: 'date-time',
      description:
        'updated_at do registro quando foi aberto; se mudou, a edição devolve 409.',
    }),
    IsOptional(),
    IsISO8601({}, { message: 'Versão do registro inválida.' }),
  );
}

/**
 * Controle de concorrência otimista das edições pela web.
 *
 * O formulário envia `expected_updated_at` com o `updated_at` que tinha ao
 * abrir o registro. Se o registro mudou depois (outra pessoa ou o app),
 * a gravação é recusada com 409 em vez de sobrescrever o que já foi salvo.
 * O campo é opcional para não quebrar clientes antigos.
 */
export function assertExpectedVersion(
  current: Date | string,
  expected: string | undefined,
): void {
  if (expected === undefined) return;
  if (new Date(current).getTime() !== new Date(expected).getTime())
    throw new ConflictException({
      code: 'STALE_VERSION',
      message:
        'Este registro foi alterado por outra pessoa ou pelo app depois que você o abriu. Recarregue e refaça a alteração.',
    });
}
