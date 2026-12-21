import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * Cadastro do projeto alinhado ao sistema anterior:
 * - projects.open_reason: motivo de o projeto seguir em aberto (lista fixa,
 *   gravada como texto);
 * - project_units.estimated_assets: quantidade estimada de itens de cada unidade.
 *
 * Aditiva e repetível: só cria a coluna que falta; o down remove as duas.
 * Os dados novos do contrato (ano, UF, local da vistoria, comissão de parceiro)
 * ficam no JSON do contrato e não precisam de coluna.
 */
export class ProjectOpenReasonUnitAssets1797000000001 implements MigrationInterface {
  name = 'ProjectOpenReasonUnitAssets1797000000001';

  async up(q: QueryRunner): Promise<void> {
    if (!(await q.hasColumn('projects', 'open_reason')))
      await q.addColumn(
        'projects',
        new TableColumn({
          name: 'open_reason',
          type: 'varchar',
          length: '40',
          isNullable: true,
        }),
      );
    if (!(await q.hasColumn('project_units', 'estimated_assets')))
      await q.addColumn(
        'project_units',
        new TableColumn({
          name: 'estimated_assets',
          type: 'int',
          isNullable: true,
        }),
      );
  }

  async down(q: QueryRunner): Promise<void> {
    if (await q.hasColumn('project_units', 'estimated_assets'))
      await q.dropColumn('project_units', 'estimated_assets');
    if (await q.hasColumn('projects', 'open_reason'))
      await q.dropColumn('projects', 'open_reason');
  }
}
