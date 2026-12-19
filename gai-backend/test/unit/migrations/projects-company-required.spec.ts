import { ProjectsCompanyRequired1796900000001 } from '../../../src/migrations/1796900000001-projects-company-required';

describe('ProjectsCompanyRequired1796900000001 (MySQL)', () => {
  const runner = (withoutCompany: number | string) => {
    const queries: string[] = [];
    return {
      queries,
      queryRunner: {
        connection: { options: { type: 'mysql' } },
        query: jest.fn((sql: string) => {
          queries.push(sql);
          if (/COUNT\(\*\)/i.test(sql))
            return Promise.resolve([{ total: withoutCompany }]);
          return Promise.resolve();
        }),
      },
    };
  };

  it('para sem alterar nada quando há projeto sem empresa', async () => {
    const up = runner('2');
    await expect(
      new ProjectsCompanyRequired1796900000001().up(up.queryRunner as never),
    ).rejects.toThrow(/Há 2 projeto\(s\) sem empresa contratante/);
    expect(up.queries.some((sql) => /ALTER TABLE/i.test(sql))).toBe(false);
  });

  it('torna company_id obrigatório quando todos os projetos têm empresa', async () => {
    const up = runner(0);
    await new ProjectsCompanyRequired1796900000001().up(
      up.queryRunner as never,
    );
    expect(up.queries.at(-1)).toBe(
      'ALTER TABLE projects MODIFY company_id BIGINT UNSIGNED NOT NULL',
    );
  });

  it('down volta a aceitar projeto sem empresa', async () => {
    const down = runner(0);
    await new ProjectsCompanyRequired1796900000001().down(
      down.queryRunner as never,
    );
    expect(down.queries).toEqual([
      'ALTER TABLE projects MODIFY company_id BIGINT UNSIGNED NULL',
    ]);
  });
});
