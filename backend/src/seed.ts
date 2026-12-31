import bcrypt from 'bcryptjs';
import { pool, query, withTransaction } from './db';

async function main() {
  const existing = await query(`SELECT COUNT(*)::int AS c FROM users`);
  if (existing.rows[0].c > 0) {
    console.log('Seed skipped: users already exist.');
    await pool.end();
    return;
  }

  const hash = (pwd: string) => bcrypt.hash(pwd, 10);

  await withTransaction(async (client) => {
    const c1 = await client.query(
      `INSERT INTO companies (name) VALUES ('宏远建筑劳务有限公司') RETURNING id`
    );
    const c2 = await client.query(
      `INSERT INTO companies (name) VALUES ('鑫盛工程劳务有限公司') RETURNING id`
    );
    const company1 = c1.rows[0].id;

    const usersData: [string, string, string, string, boolean][] = [
      ['boss', 'boss123', '张老板', 'boss', true],
      ['manager', 'manager123', '李经理', 'manager', false],
      ['tech', 'tech123', '王技术', 'technician', false],
      ['pm', 'pm123', '赵项目经理', 'pm', false],
    ];
    const users: Record<string, number> = {};
    for (const [username, password, real_name, role, can_view_profit] of usersData) {
      const r = await client.query(
        `INSERT INTO users (username, password_hash, real_name, role, is_active, can_view_profit)
         VALUES ($1,$2,$3,$4,TRUE,$5) RETURNING id`,
        [username, await hash(password), real_name, role, can_view_profit]
      );
      users[role] = r.rows[0].id;
    }

    // 示例项目
    const p = await client.query(
      `INSERT INTO projects (name, location, client_name, company_id, manager_user_id, status,
         start_date, expected_end_date)
       VALUES ('滨江壹号院劳务分包工程','滨江新区','滨江置业有限公司',$1,$2,'active','2026-01-01','2026-12-31')
       RETURNING id`,
      [company1, users.pm]
    );
    const projectId = p.rows[0].id;

    const ct = await client.query(
      `INSERT INTO contracts (project_id, contract_no, signed_date, progress_pay_ratio,
         completion_pay_ratio, warranty_ratio, warranty_months, note)
       VALUES ($1,'HY-2026-001','2026-01-05',70,20,5,12,'进度款70%，竣工20%，质保金5%，质保期12个月')
       RETURNING id`,
      [projectId]
    );
    const contractId = ct.rows[0].id;
    for (const [work_type, unit_price] of [['混凝土地面', '32.00'], ['内墙抹灰', '24.00']]) {
      await client.query(
        `INSERT INTO contract_items (contract_id, work_type, unit_price) VALUES ($1,$2,$3)`,
        [contractId, work_type, unit_price]
      );
    }

    const teamA = (await client.query(
      `INSERT INTO teams (name, leader_name, phone) VALUES ('A班组','陈组长','13800000001') RETURNING id`
    )).rows[0].id;
    const teamB = (await client.query(
      `INSERT INTO teams (name, leader_name, phone) VALUES ('B班组','刘组长','13800000002') RETURNING id`
    )).rows[0].id;

    for (const [teamId, rateC, rateP] of [[teamA, '18.00', '12.00'], [teamB, '17.50', '11.50']] as any[]) {
      await client.query(
        `INSERT INTO team_rates (project_id, team_id, work_type, unit_price) VALUES ($1,$2,'混凝土地面',$3)`,
        [projectId, teamId, rateC]
      );
      await client.query(
        `INSERT INTO team_rates (project_id, team_id, work_type, unit_price) VALUES ($1,$2,'内墙抹灰',$3)`,
        [projectId, teamId, rateP]
      );
    }

    const workers = [
      [teamA, '陈大勇', '510101199001011234', '混凝土地面', '320.00'],
      [teamA, '陈小军', '510101199202023456', '混凝土地面', '300.00'],
      [teamA, '周建国', '510101198803034567', '内墙抹灰', '280.00'],
      [teamB, '刘志强', '510101199104045678', '内墙抹灰', '300.00'],
      [teamB, '刘志明', '510101199305056789', '混凝土地面', '310.00'],
      [teamB, '王海涛', '510101199406067890', '内墙抹灰', '290.00'],
    ];
    for (const [teamId, name, id_card, work_type, daily_wage] of workers as any[]) {
      await client.query(
        `INSERT INTO workers (team_id, name, id_card, work_type, daily_wage, entry_date)
         VALUES ($1,$2,$3,$4,$5,'2026-01-10')`,
        [teamId, name, id_card, work_type, daily_wage]
      );
    }

    // 1号楼 1-10层，每层两个区域（地面 + 抹灰）
    const bld = await client.query(
      `INSERT INTO buildings (project_id, name) VALUES ($1,'1号楼') RETURNING id`,
      [projectId]
    );
    const buildingId = bld.rows[0].id;
    for (let i = 1; i <= 10; i++) {
      const fl = await client.query(
        `INSERT INTO floors (building_id, name, sort) VALUES ($1,$2,$3) RETURNING id`,
        [buildingId, `${i}层`, i]
      );
      const floorId = fl.rows[0].id;
      await client.query(
        `INSERT INTO zones (floor_id, name, total_quantity, work_type, team_id)
         VALUES ($1,$2,100,'混凝土地面',$3)`,
        [floorId, `${i}层地面`, i <= 5 ? teamA : teamB]
      );
      await client.query(
        `INSERT INTO zones (floor_id, name, total_quantity, work_type, team_id)
         VALUES ($1,$2,200,'内墙抹灰',$3)`,
        [floorId, `${i}层内墙抹灰`, i <= 5 ? teamA : teamB]
      );
    }

    console.log('Seed completed.');
    console.log('Test accounts:');
    console.log('  boss    / boss123     (老板，全权限)');
    console.log('  manager / manager123  (管理人员，默认无利润权限)');
    console.log('  tech    / tech123     (技术员，图纸量与区域)');
    console.log('  pm      / pm123       (现场项目经理)');
    console.log(`Example project id=${projectId}（滨江壹号院劳务分包工程）`);
  });
  await pool.end();
}

main().catch((e) => {
  console.error('Seed failed:', e);
  process.exit(1);
});
