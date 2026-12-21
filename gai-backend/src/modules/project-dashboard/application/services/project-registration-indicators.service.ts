import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In, IsNull, Not } from 'typeorm';
import { hasAllPermissions } from '../../../auth/application/services/permission-access';
import {
  PERMISSION_RESOLVER,
  type PermissionResolver,
} from '../../../auth/domain/ports/permission-resolver.port';
import { ProjectUnitEntity } from '../../../companies/infrastructure/persistence/project-unit.entity';
import { ContractEntity } from '../../../contracts/contract.entity';
import { FinanceSettingsService } from '../../../finance-settings/finance-settings.service';
import { InventoryItemStatus } from '../../../inventory-items/domain/enums/inventory-item-status.enum';
import { InventoryItemEntity } from '../../../inventory-items/infrastructure/persistence/inventory-item.entity';
import {
  money,
  projectCostFigures,
} from '../../../payments-expenses/domain/project-cost.formulas';
import {
  fromCents,
  toCents,
} from '../../../payments-expenses/domain/remuneration.formulas';
import { ExpenseEntity } from '../../../payments-expenses/infrastructure/persistence/expense.entity';
import { FieldAgentPaymentEntity } from '../../../payments-expenses/infrastructure/persistence/field-agent-payment.entity';
import {
  ProjectActorContext,
  ProjectScopeService,
} from '../../../projects/application/services/project-scope.service';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../../projects/domain/ports/project.repository.port';
import type { ProjectRegistrationIndicatorsDto } from '../dto/project-registration-indicators.dto';

/** Itens que não foram encontrados em campo ou saíram da base não contam como localizados. */
const NOT_LOCATED = [
  InventoryItemStatus.NOT_FOUND,
  InventoryItemStatus.DUPLICATED,
  InventoryItemStatus.REMOVED,
  InventoryItemStatus.INACTIVE,
];
/** Para o valor justo só não entram itens duplicados ou fora da base. */
const OUT_OF_BASE = [
  InventoryItemStatus.DUPLICATED,
  InventoryItemStatus.REMOVED,
  InventoryItemStatus.INACTIVE,
];

/**
 * Indicadores do Resumo do projeto (colunas calculadas da aba Projetos do
 * Netlify). Cada grupo só é calculado com a permissão do módulo de origem;
 * sem ela, vem nulo e nada daquele módulo é lido.
 */
@Injectable()
export class ProjectRegistrationIndicatorsService {
  constructor(
    private readonly ds: DataSource,
    @Inject(PROJECT_REPOSITORY) private readonly projects: ProjectRepository,
    private readonly scope: ProjectScopeService,
    private readonly settings: FinanceSettingsService,
    @Inject(PERMISSION_RESOLVER)
    private readonly permissions: PermissionResolver,
  ) {}

  async get(
    projectId: number,
    actor: ProjectActorContext,
  ): Promise<ProjectRegistrationIndicatorsDto> {
    const project = await this.projects.findById(projectId);
    if (!project)
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Projeto não encontrado.',
      });
    this.scope.assertCanAccessProject(actor, project.organizationId);
    const organizationId = project.organizationId;
    const can = (key: string) =>
      hasAllPermissions(actor, [key], this.permissions);
    const [units, items, payments, expenses, contracts] = await Promise.all([
      can('project-units:read'),
      can('inventory-items:read'),
      can('payments:read'),
      can('expenses:read'),
      can('contracts:read'),
    ]);
    const where = { organizationId, projectId };
    const needContracts = contracts || payments;
    const live = needContracts
      ? (await this.ds.getRepository(ContractEntity).find({ where }))
          .map((row) => row.data)
          .filter((data) => !['cancelled', 'archived'].includes(data.status))
      : [];
    const contractItems = live.reduce(
      (sum, data) => sum + (data.estimated_assets ?? 0),
      0,
    );

    const addresses = units
      ? {
          count: await this.ds.getRepository(ProjectUnitEntity).count({
            where,
          }),
        }
      : null;

    const inventory = items
      ? await this.inventory(organizationId, projectId, contractItems)
      : null;

    const parameters = await this.parameters(organizationId);
    const cost =
      payments || expenses
        ? projectCostFigures({
            contracts: live,
            payments: payments
              ? await this.ds.getRepository(FieldAgentPaymentEntity).find({
                  where,
                  select: { status: true, finalAmount: true },
                })
              : [],
            expenses: expenses
              ? await this.ds.getRepository(ExpenseEntity).find({
                  where,
                  select: {
                    status: true,
                    amount: true,
                    expenseType: true,
                  },
                })
              : [],
            alertPct: parameters?.technician_expense_alert_pct ?? null,
          })
        : null;

    return {
      addresses,
      inventory,
      technicians:
        payments && cost
          ? {
              expenses: cost.agents_cost,
              pct: cost.technician_pct,
              pct_alert: cost.technician_pct_alert,
              alert_pct: parameters?.technician_expense_alert_pct ?? null,
            }
          : null,
      expenses:
        expenses && cost
          ? {
              non_reimbursable: cost.non_reimbursable_expenses,
              unclassified: cost.unclassified_expenses,
            }
          : null,
      budget: contracts ? this.budget(live, contractItems, parameters) : null,
    };
  }

  private async inventory(
    organizationId: number,
    projectId: number,
    contractItems: number,
  ) {
    const repo = this.ds.getRepository(InventoryItemEntity);
    const located = await repo.count({
      where: { organizationId, projectId, status: Not(In(NOT_LOCATED)) },
    });
    const valued = await repo.find({
      where: {
        organizationId,
        projectId,
        status: Not(In(OUT_OF_BASE)),
        usedValue: Not(IsNull()),
      },
      select: { usedValue: true },
    });
    const fairValue = valued.reduce(
      (sum, item) => sum + toCents(money(item.usedValue)),
      0n,
    );
    return {
      located_items: located,
      completion_pct:
        contractItems > 0 ? ((located / contractItems) * 100).toFixed(1) : null,
      fair_value: valued.length ? fromCents(fairValue) : null,
      valued_items: valued.length,
    };
  }

  /** Orçado com os parâmetros financeiros vigentes (diária, produtividade e % de despesas). */
  private budget(
    live: ContractEntity['data'][],
    contractItems: number,
    parameters: Awaited<
      ReturnType<ProjectRegistrationIndicatorsService['parameters']>
    >,
  ) {
    if (!parameters)
      return {
        settings_missing: true,
        inventory: null,
        expenses: null,
        daily_rate: null,
        items_per_day: null,
        expenses_pct: null,
      };
    const perDay = BigInt(parameters.budget_productivity_items_per_day);
    const inventory =
      contractItems > 0
        ? fromCents(
            (BigInt(contractItems) * toCents(parameters.default_daily_rate) +
              perDay / 2n) /
              perDay,
          )
        : null;
    // Como no Netlify: só há orçado de despesas quando elas são da empresa.
    const companyPays = live.some(
      (data) => data.expenses_paid_by === 'company',
    );
    const contractValue = live.reduce(
      (sum, data) =>
        sum + toCents(money(data.current_value ?? data.original_value)),
      0n,
    );
    const pct = toCents(parameters.budgeted_non_reimbursable_expense_pct);
    const expenses =
      companyPays && contractValue > 0n
        ? fromCents((contractValue * pct + 5000n) / 10000n)
        : null;
    return {
      settings_missing: false,
      inventory,
      expenses,
      daily_rate: parameters.default_daily_rate,
      items_per_day: parameters.budget_productivity_items_per_day,
      expenses_pct: parameters.budgeted_non_reimbursable_expense_pct,
    };
  }

  /** Sem versão vigente dos parâmetros, o orçado fica em branco (não inventa valor). */
  private async parameters(organizationId: number) {
    try {
      return await this.settings.valuesAt(organizationId);
    } catch {
      return null;
    }
  }
}
