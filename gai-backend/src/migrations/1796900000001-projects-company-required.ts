import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Empresa contratante obrigatória no projeto (projects.company_id NOT NULL).
 *
 * A API já exige a empresa na criação e não a altera depois; aqui o banco passa
 * a garantir o mesmo. Antes de alterar, confere se existe projeto sem empresa
 * (inclusive excluído): se existir, para sem mudar nada e diz como reconciliar.
 * Nenhum dado é preenchido automaticamente: escolher a empresa é decisão de negócio.
 *
 * Portável: SQL próprio no MySQL (MODIFY mantém índice e chave estrangeira);
 * nos demais drivers, changeColumn do TypeORM.
 */
export class ProjectsCompanyRequired1796900000001 implements MigrationInterface {
  name = 'ProjectsCompanyRequired1796900000001';

  async up(q: QueryRunner): Promise<void> {
    const missing = (await q.query(
      'SELECT COUNT(*) AS total FROM projects WHERE company_id IS NULL',
    )) as Array<{ total: number | string }>;
    const total = Number(missing[0]?.total ?? 0);
    if (total > 0)
      throw new Error(
        `Há ${total} projeto(s) sem empresa contratante (projects.company_id IS NULL). ` +
          'Vincule a empresa correta a cada um antes de rodar esta migration; nada foi alterado.',
      );
    await this.setNullable(q, false);
  }

  async down(q: QueryRunner): Promise<void> {
    await this.setNullable(q, true);
  }

  private async setNullable(q: QueryRunner, nullable: boolean): Promise<void> {
    if (q.connection.options.type === 'mysql') {
      await q.query(
        `ALTER TABLE projects MODIFY company_id BIGINT UNSIGNED ${nullable ? 'NULL' : 'NOT NULL'}`,
      );
      return;
    }
    const table = await q.getTable('projects');
    const column = table?.findColumnByName('company_id');
    if (!table || !column)
      throw new Error('projects.company_id não encontrado.');
    const changed = column.clone();
    changed.isNullable = nullable;
    await q.changeColumn(table, column, changed);
  }
}
