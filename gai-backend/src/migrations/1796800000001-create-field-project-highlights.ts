import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pendências - Campo (paridade com o Netlify): destaque amarelo/roxo da linha do
 * projeto na lista geral, compartilhado pela equipe. Um registro por projeto, com
 * revisão para recusar gravação sobre alteração mais recente. Só cria a tabela.
 */
export class CreateFieldProjectHighlights1796800000001 implements MigrationInterface {
  name = 'CreateFieldProjectHighlights1796800000001';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS field_project_highlights (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, organization_id BIGINT UNSIGNED NOT NULL, project_id BIGINT UNSIGNED NOT NULL,
      color VARCHAR(10) NULL, revision INT NOT NULL DEFAULT 1, updated_by_id BIGINT UNSIGNED NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY(id), UNIQUE KEY uq_field_project_highlight(organization_id,project_id),
      FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id),
      FOREIGN KEY(updated_by_id) REFERENCES users(id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS field_project_highlights');
  }
}
