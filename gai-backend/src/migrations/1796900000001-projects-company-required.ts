import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Empresa contratante obrigatória no projeto (projects.company_id NOT NULL).
 *
 * A API já exige a empresa na criação e não a altera depois; aqui o banco passa
 * a garantir o mesmo. Antes de alterar, confere se existe projeto sem empresa
 * (inclusive excluído): se existir, para sem mudar nada e diz como reconciliar.
 * Nenhum dado é preenchido automaticamente: escolher a empresa é decisão de negócio.
 *
 * Portável: SQL próprio no MySQL; nos demais drivers, changeColumn do TypeORM.
 * No MySQL a coluna está na chave estrangeira fk_projects_company, e algumas
 * versões recusam mudar a nulidade de coluna de chave estrangeira
 * (ER_FK_COLUMN_CANNOT_CHANGE). Por isso a chave é removida, a coluna alterada
 * (mantendo o tipo que ela já tem no banco) e a chave recriada igual à original. O MySQL não desfaz DDL em transação: se a
 * alteração falhar, a chave é recriada antes de devolver o erro, e uma nova
 * execução funciona mesmo que a chave já tenha sido removida.
 */
const FOREIGN_KEY = 'fk_projects_company';
const ADD_FOREIGN_KEY = `ALTER TABLE projects ADD CONSTRAINT ${FOREIGN_KEY} FOREIGN KEY (company_id) REFERENCES companies(id)`;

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
      await this.setNullableMysql(q, nullable);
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

  private async setNullableMysql(
    q: QueryRunner,
    nullable: boolean,
  ): Promise<void> {
    const existing = (await q.query(
      `SELECT COUNT(*) AS total FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'projects'
          AND CONSTRAINT_NAME = '${FOREIGN_KEY}' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    )) as Array<{ total: number | string }>;
    const column = (await q.query(
      `SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects'
          AND COLUMN_NAME = 'company_id'`,
    )) as Array<{ type: string }>;
    const type = column[0]?.type;
    if (!type || !/^[a-z]+(\(\d+\))?( unsigned)?$/i.test(type))
      throw new Error(
        `Tipo inesperado em projects.company_id: ${type ?? 'ausente'}.`,
      );
    if (Number(existing[0]?.total ?? 0) > 0)
      await q.query(`ALTER TABLE projects DROP FOREIGN KEY ${FOREIGN_KEY}`);
    try {
      await q.query(
        `ALTER TABLE projects MODIFY company_id ${type.toUpperCase()} ${nullable ? 'NULL' : 'NOT NULL'}`,
      );
    } finally {
      await q.query(ADD_FOREIGN_KEY);
    }
  }
}
