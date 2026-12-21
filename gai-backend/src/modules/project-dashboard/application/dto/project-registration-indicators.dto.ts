import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegistrationAddressesDto {
  @ApiProperty({ type: 'integer' }) count!: number;
}

export class RegistrationInventoryDto {
  @ApiProperty({ type: 'integer', description: 'Itens localizados em campo' })
  located_items!: number;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Itens localizados ÷ itens do contrato × 100 (1 casa)',
  })
  completion_pct!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Soma do valor usado (valor justo) dos itens avaliados',
  })
  fair_value!: string | null;
  @ApiProperty({ type: 'integer' }) valued_items!: number;
}

export class RegistrationTechniciansDto {
  @ApiProperty({ description: 'Σ valor final das diárias, sem canceladas' })
  expenses!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  pct!: string | null;
  @ApiProperty() pct_alert!: boolean;
  @ApiPropertyOptional({ type: String, nullable: true })
  alert_pct!: string | null;
}

export class RegistrationExpensesDto {
  @ApiProperty() non_reimbursable!: string;
  @ApiProperty({ type: 'integer', description: 'Despesas sem tipo' })
  unclassified!: number;
}

export class RegistrationBudgetDto {
  @ApiProperty() settings_missing!: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Itens do contrato ÷ produtividade × diária',
  })
  inventory!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      '% orçado × valor do contrato, quando as despesas são da empresa',
  })
  expenses!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  daily_rate!: string | null;
  @ApiPropertyOptional({ type: 'integer', nullable: true })
  items_per_day!: number | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  expenses_pct!: string | null;
}

/** Cada grupo vem nulo quando o usuário não tem a permissão do módulo de origem. */
export class ProjectRegistrationIndicatorsDto {
  @ApiPropertyOptional({ type: RegistrationAddressesDto, nullable: true })
  addresses!: RegistrationAddressesDto | null;
  @ApiPropertyOptional({ type: RegistrationInventoryDto, nullable: true })
  inventory!: RegistrationInventoryDto | null;
  @ApiPropertyOptional({ type: RegistrationTechniciansDto, nullable: true })
  technicians!: RegistrationTechniciansDto | null;
  @ApiPropertyOptional({ type: RegistrationExpensesDto, nullable: true })
  expenses!: RegistrationExpensesDto | null;
  @ApiPropertyOptional({ type: RegistrationBudgetDto, nullable: true })
  budget!: RegistrationBudgetDto | null;
}
