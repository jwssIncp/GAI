import { TableColumn } from 'typeorm';
import { ProjectOpenReasonUnitAssets1797000000001 } from '../../../src/migrations/1797000000001-project-open-reason-unit-assets';

describe('ProjectOpenReasonUnitAssets1797000000001', () => {
  const runner = (existing: string[]) => {
    const added: Array<[string, TableColumn]> = [];
    const dropped: Array<[string, string]> = [];
    return {
      added,
      dropped,
      queryRunner: {
        hasColumn: jest.fn((table: string, column: string) =>
          Promise.resolve(existing.includes(`${table}.${column}`)),
        ),
        addColumn: jest.fn((table: string, column: TableColumn) => {
          added.push([table, column]);
          return Promise.resolve();
        }),
        dropColumn: jest.fn((table: string, column: string) => {
          dropped.push([table, column]);
          return Promise.resolve();
        }),
      },
    };
  };

  it('cria as duas colunas anuláveis com tipos portáveis', async () => {
    const up = runner([]);
    await new ProjectOpenReasonUnitAssets1797000000001().up(
      up.queryRunner as never,
    );
    expect(
      up.added.map(([table, c]) => [
        table,
        c.name,
        c.type,
        c.length,
        c.isNullable,
      ]),
    ).toEqual([
      ['projects', 'open_reason', 'varchar', '40', true],
      ['project_units', 'estimated_assets', 'int', '', true],
    ]);
  });

  it('é repetível: não recria coluna existente', async () => {
    const up = runner([
      'projects.open_reason',
      'project_units.estimated_assets',
    ]);
    await new ProjectOpenReasonUnitAssets1797000000001().up(
      up.queryRunner as never,
    );
    expect(up.added).toEqual([]);
  });

  it('down remove as duas colunas', async () => {
    const down = runner([
      'projects.open_reason',
      'project_units.estimated_assets',
    ]);
    await new ProjectOpenReasonUnitAssets1797000000001().down(
      down.queryRunner as never,
    );
    expect(down.dropped).toEqual([
      ['project_units', 'estimated_assets'],
      ['projects', 'open_reason'],
    ]);
  });
});
