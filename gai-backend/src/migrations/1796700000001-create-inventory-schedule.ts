import { MigrationInterface, QueryRunner } from 'typeorm';

const PERMISSIONS = [
  {
    key: 'inventory-schedule:read',
    action: 'read',
    description: 'Consultar o cronograma do inventário e o histórico',
    // Quem já consulta os itens inventariados passa a ver o cronograma.
    source: 'inventory-items:read',
  },
  {
    key: 'inventory-schedule:edit',
    action: 'edit',
    description:
      'Editar o cronograma do inventário (linhas, situação, ordem e sugestão do kick-off)',
    // Quem já edita os itens inventariados passa a editar o cronograma.
    source: 'inventory-items:update',
  },
];

/**
 * Cronograma do Inventário (paridade com o Netlify): uma linha por unidade do cliente,
 * com Código Investor fixo, situação, quantidades e datas; histórico de alterações.
 * As permissões novas são dadas só a quem já tinha a permissão correspondente dos
 * itens inventariados. Só acrescenta; não tira nada de nenhum perfil. Repetível.
 */
export class CreateInventorySchedule1796700000001 implements MigrationInterface {
  name = 'CreateInventorySchedule1796700000001';

  async up(q: QueryRunner): Promise<void> {
    const common =
      'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, organization_id BIGINT UNSIGNED NOT NULL, project_id BIGINT UNSIGNED NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY(id)';
    const engine =
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    await q.query(`CREATE TABLE IF NOT EXISTS inventory_schedules (${common}, next_code INT NOT NULL DEFAULT 1, revision INT NOT NULL DEFAULT 1, suggested_unit_ids JSON NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_inventory_schedule_project(organization_id,project_id), UNIQUE KEY uq_inventory_schedule_scope(id,organization_id,project_id),
      FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id)) ${engine}`);
    await q.query(`CREATE TABLE IF NOT EXISTS inventory_schedule_rows (${common}, schedule_id BIGINT UNSIGNED NOT NULL, code INT NOT NULL, position INT NOT NULL,
      client_code VARCHAR(100) NULL, company VARCHAR(200) NULL, address VARCHAR(500) NULL, state VARCHAR(2) NULL, city VARCHAR(120) NULL,
      expected_quantity INT NULL, found_quantity INT NULL, start_date DATE NULL, end_date DATE NULL,
      contact VARCHAR(200) NULL, phone VARCHAR(60) NULL, technician VARCHAR(200) NULL, status VARCHAR(20) NOT NULL DEFAULT 'waiting',
      source_unit_id BIGINT UNSIGNED NULL, revision INT NOT NULL DEFAULT 1, updated_by_id BIGINT UNSIGNED NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_inventory_schedule_row_code(schedule_id,code), INDEX idx_inventory_schedule_rows_scope(organization_id,project_id,schedule_id,position),
      FOREIGN KEY(schedule_id,organization_id,project_id) REFERENCES inventory_schedules(id,organization_id,project_id),
      FOREIGN KEY(source_unit_id) REFERENCES company_units(id), FOREIGN KEY(updated_by_id) REFERENCES users(id)) ${engine}`);
    await q.query(`CREATE TABLE IF NOT EXISTS inventory_schedule_audit_logs (${common}, schedule_id BIGINT UNSIGNED NOT NULL, row_code INT NULL,
      performed_by_id BIGINT UNSIGNED NOT NULL, operation VARCHAR(40) NOT NULL, changes JSON NOT NULL,
      INDEX idx_inventory_schedule_audit_scope(organization_id,project_id,schedule_id),
      FOREIGN KEY(schedule_id,organization_id,project_id) REFERENCES inventory_schedules(id,organization_id,project_id),
      FOREIGN KEY(performed_by_id) REFERENCES users(id)) ${engine}`);
    for (const permission of PERMISSIONS) {
      await q.query(
        'INSERT INTO permissions (`key`,resource,action,scope,description) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE `key`=`key`',
        [
          permission.key,
          'inventory-schedule',
          permission.action,
          'ORGANIZATION',
          permission.description,
        ],
      );
      await q.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         SELECT rp.role_id, target.id
           FROM role_permissions rp
           JOIN permissions source ON source.id = rp.permission_id AND source.\`key\` = ?
           JOIN permissions target ON target.\`key\` = ?
          WHERE NOT EXISTS (
            SELECT 1 FROM role_permissions existing
             WHERE existing.role_id = rp.role_id AND existing.permission_id = target.id
          )`,
        [permission.source, permission.key],
      );
    }
  }

  async down(q: QueryRunner): Promise<void> {
    for (const permission of PERMISSIONS) {
      await q.query(
        'DELETE rp FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE p.`key` = ?',
        [permission.key],
      );
      await q.query('DELETE FROM permissions WHERE `key` = ?', [
        permission.key,
      ]);
    }
    for (const table of [
      'inventory_schedule_audit_logs',
      'inventory_schedule_rows',
      'inventory_schedules',
    ])
      await q.query(`DROP TABLE IF EXISTS ${table}`);
  }
}
