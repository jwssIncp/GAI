import { IsCivilDate } from '../../common/validation/civil-date';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const UF =
  /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/;
/** Dia do ano como mês×100 + dia (ex.: 30/11 = 1130), sem o ano. */
const MONTH_DAY = /^(0?[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/;

/**
 * Filtros pelos dados do contrato do projeto (Painel Geral, indicadores comerciais e
 * listagem de projetos). Todos exigem `commercial-indicators:read`.
 */
export class CommercialFilterQueryDto {
  @IsOptional()
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  contract_from?: string;
  @IsOptional()
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  contract_to?: string;
  /** Ano da data do contrato. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(9999)
  contract_year?: number;
  /** Mês da data do contrato, em qualquer ano. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  contract_month?: number;
  /**
   * Janela por dia e mês, em todos os anos ("Até 30/11", "Até data atual", "Últimos 3
   * meses"): mês×100 + dia. Início maior que o fim atravessa a virada do ano.
   */
  @IsOptional()
  @Matches(MONTH_DAY)
  contract_md_from?: string;
  @IsOptional()
  @Matches(MONTH_DAY)
  contract_md_to?: string;
  @IsOptional()
  @Matches(/^(draft|active|suspended|completed|cancelled|archived)$/)
  contract_status?: string;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  segment?: string;
  @IsOptional()
  @Matches(UF)
  contract_state?: string;
  /** Natureza do cliente registrada no contrato. */
  @IsOptional()
  @Matches(/^(public|private)$/)
  client_sector?: string;
  @IsOptional()
  @Matches(/^(true|false)$/)
  recurring?: string;
  /** Um serviço, ou vários separados por vírgula (o contrato precisa ter todos). */
  @IsOptional()
  @IsString()
  @MaxLength(240)
  service?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  assets_min?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  assets_max?: number;
}
