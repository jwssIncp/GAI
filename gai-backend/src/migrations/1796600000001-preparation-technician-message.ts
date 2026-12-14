import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * Mensagens de WhatsApp do kick-off (ao técnico e do grupo do projeto), como o e-mail ao
 * cliente: o texto fica na versão do modelo da organização e a versão editada fica no kick-off,
 * com a revisão das respostas em que se baseia e um controle de concorrência próprio.
 * Aditiva e repetível.
 */
const PREFIXES = ['guidance', 'group_message'];

export class PreparationTechnicianMessage1796600000001 implements MigrationInterface {
  name = 'PreparationTechnicianMessage1796600000001';

  async up(q: QueryRunner): Promise<void> {
    for (const prefix of PREFIXES) {
      if (!(await q.hasColumn('preparation_template_versions', prefix)))
        await q.addColumn(
          'preparation_template_versions',
          new TableColumn({ name: prefix, type: 'json', isNullable: true }),
        );
      const columns = [
        new TableColumn({
          name: `${prefix}_text`,
          type: 'text',
          isNullable: true,
        }),
        new TableColumn({
          name: `${prefix}_source_revision`,
          type: 'int',
          isNullable: true,
        }),
        new TableColumn({
          name: `${prefix}_version`,
          type: 'int',
          isNullable: false,
          default: 0,
        }),
        new TableColumn({
          name: `${prefix}_updated_by_id`,
          type: 'bigint',
          unsigned: true,
          isNullable: true,
        }),
        new TableColumn({
          name: `${prefix}_updated_at`,
          type: 'datetime',
          precision: 3,
          isNullable: true,
        }),
      ];
      for (const column of columns)
        if (!(await q.hasColumn('project_preparations', column.name)))
          await q.addColumn('project_preparations', column);
    }
  }

  async down(q: QueryRunner): Promise<void> {
    for (const prefix of PREFIXES) {
      for (const suffix of [
        'updated_at',
        'updated_by_id',
        'version',
        'source_revision',
        'text',
      ])
        if (await q.hasColumn('project_preparations', `${prefix}_${suffix}`))
          await q.dropColumn('project_preparations', `${prefix}_${suffix}`);
      if (await q.hasColumn('preparation_template_versions', prefix))
        await q.dropColumn('preparation_template_versions', prefix);
    }
  }
}
