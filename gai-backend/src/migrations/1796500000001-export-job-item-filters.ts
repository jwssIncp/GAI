import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * Exportação de itens com os filtros da lista (lote 4 da validação do
 * inventário): guarda no job os filtros usados. Aditiva e repetível.
 */
export class ExportJobItemFilters1796500000001 implements MigrationInterface {
  name = 'ExportJobItemFilters1796500000001';

  async up(q: QueryRunner): Promise<void> {
    if (!(await q.hasColumn('export_jobs', 'item_filters')))
      await q.addColumn(
        'export_jobs',
        new TableColumn({
          name: 'item_filters',
          type: 'json',
          isNullable: true,
        }),
      );
  }

  async down(q: QueryRunner): Promise<void> {
    if (await q.hasColumn('export_jobs', 'item_filters'))
      await q.dropColumn('export_jobs', 'item_filters');
  }
}
