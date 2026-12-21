import { ProjectsCompanyRequired1796900000001 } from '../../../src/migrations/1796900000001-projects-company-required';

describe('ProjectsCompanyRequired1796900000001 (MySQL)', () => {
  const ADD_FK =
    'ALTER TABLE projects ADD CONSTRAINT fk_projects_company FOREIGN KEY (company_id) REFERENCES companies(id)';
  const runner = (
    withoutCompany: number | string,
    { foreignKey = 1, failModify = false, columnType = 'bigint unsigned' } = {},
  ) => {
    const queries: string[] = [];
    return {
      queries,
      queryRunner: {
        connection: { options: { type: 'mysql' } },
        query: jest.fn((sql: string) => {
          queries.push(sql);
          if (/COLUMN_TYPE/i.test(sql))
            return Promise.resolve([{ type: columnType }]);
          if (/information_schema/i.test(sql))
            return Promise.resolve([{ total: foreignKey }]);
          if (failModify && /MODIFY/i.test(sql))
            return Promise.reject(new Error('falhou'));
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
    expect(up.queries.slice(3)).toEqual([
      'ALTER TABLE projects DROP FOREIGN KEY fk_projects_company',
      'ALTER TABLE projects MODIFY company_id BIGINT UNSIGNED NOT NULL',
      ADD_FK,
    ]);
  });

  it('funciona de novo se a chave estrangeira já tinha sido removida', async () => {
    const up = runner(0, { foreignKey: 0 });
    await new ProjectsCompanyRequired1796900000001().up(
      up.queryRunner as never,
    );
    expect(up.queries.slice(3)).toEqual([
      'ALTER TABLE projects MODIFY company_id BIGINT UNSIGNED NOT NULL',
      ADD_FK,
    ]);
  });

  it('recria a chave estrangeira se a alteração da coluna falhar', async () => {
    const up = runner(0, { failModify: true });
    await expect(
      new ProjectsCompanyRequired1796900000001().up(up.queryRunner as never),
    ).rejects.toThrow('falhou');
    expect(up.queries.at(-1)).toBe(ADD_FK);
  });

  it('mantém o tipo que a coluna já tem no banco', async () => {
    const up = runner(0, { columnType: 'bigint' });
    await new ProjectsCompanyRequired1796900000001().up(
      up.queryRunner as never,
    );
    expect(up.queries).toContain(
      'ALTER TABLE projects MODIFY company_id BIGINT NOT NULL',
    );
  });

  it('down volta a aceitar projeto sem empresa', async () => {
    const down = runner(0);
    await new ProjectsCompanyRequired1796900000001().down(
      down.queryRunner as never,
    );
    expect(down.queries.slice(2)).toEqual([
      'ALTER TABLE projects DROP FOREIGN KEY fk_projects_company',
      'ALTER TABLE projects MODIFY company_id BIGINT UNSIGNED NULL',
      ADD_FK,
    ]);
  });
});
