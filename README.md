# 劳务工程项目管理 ERP

面向混凝土地面与内墙抹灰劳务公司的第一期核心链路系统：中标建档 → 合同（单价/付款条款）→ 楼栋/楼层/区域图纸总量 → 现场进度提报 → 产值提报（月度/节点）→ 甲方核定 → 开票 → 甲方付款；成本端管理班组包干/日工考勤结算与工人工资；合同与凭证文档上传；全操作审计日志。

## 技术栈

- 前端：Vue 3 + Vite + Element Plus + Vue Router + Axios，响应式布局，手机端进度提报单独优化
- 后端：Node.js + Express + TypeScript，JWT + bcrypt 鉴权，角色权限中间件
- 数据库：PostgreSQL，金额 `numeric(14,2)`、面积 `numeric(12,2)`，后端全程 `decimal.js` 计算，前端只展示
- 文件：本地 `uploads/` 目录（预留 StorageDriver 对象存储接口层），图片 `sharp` 压缩：长边 ≤1920px、JPEG 质量 80
- 部署：Docker Compose（app + postgres + nginx HTTPS 反代）

## 目录结构

```
.
├── backend/
│   ├── schema.sql              # 数据库表结构（迁移脚本执行）
│   ├── src/
│   │   ├── index.ts            # Express 入口、统一鉴权、审计兜底中间件
│   │   ├── config.ts / db.ts   # 配置、PostgreSQL 连接池与事务
│   │   ├── middleware/         # auth（JWT/角色）、audit（审计日志）
│   │   ├── routes/             # auth/users/companies/projects/structures/progress/claims/finance/labor/materials/documents/dashboard/audit/reports
│   │   ├── utils/              # money(decimal.js)、metrics、storage、http
│   │   ├── seed.ts             # 种子数据
│   │   └── scripts/migrate.ts  # 建表迁移
│   └── uploads/                # 本地文件存储
├── frontend/
│   └── src/
│       ├── views/              # 登录/工作台/项目/进度提报/提报单/班组工人/结算/文档/用户/日志/报表
│       ├── components/         # AppLayout、StructureTab、LaborTab、DocumentsPanel
│       ├── api/ stores/ router/
├── deploy/                     # Dockerfile、nginx.conf、entrypoint、backup.sh
├── docker-compose.yml
└── .env.example
```

## 一、Docker Compose 一键部署（推荐）

```bash
cp .env.example .env
# 修改 .env 中的 POSTGRES_PASSWORD、JWT_SECRET、ERP_DOMAIN
docker compose up -d --build
```

- 首次启动自动执行数据库迁移；`SEED_ON_START=true` 时自动写入种子数据（已有用户时自动跳过）
- Nginx 监听 `80`（跳转 HTTPS）与 `443`；证书卷 `nginx_certs` 首次启动时自动生成自签名证书
- 生产环境将真实证书 `fullchain.pem` / `privkey.pem` 放入 `nginx_certs` 对应卷（或修改 compose 挂载宿主证书目录）
- 访问：`https://<服务器地址>`（自签名证书浏览器会提示，继续访问即可）
- 端口可通过 `.env` 的 `HTTP_PORT` / `HTTPS_PORT` 调整

## 二、本地开发运行

前置：Node.js ≥ 20、PostgreSQL ≥ 14。

```bash
# 1) 准备数据库（示例）
createdb labor_erp

# 2) 根目录 .env（后端读取）
cat > .env <<'EOF'
DATABASE_URL=postgres://postgres:postgres@localhost:5432/labor_erp
JWT_SECRET=dev-secret-change-me
PORT=3001
UPLOAD_DIR=./backend/uploads
EOF

# 3) 后端
cd backend
npm install
npm run migrate
npm run seed
npm run dev          # http://localhost:3001

# 4) 前端（新终端）
cd frontend
npm install
npm run dev          # http://localhost:5173 ，/api 代理到 3001
```

种子数据测试账号：

| 角色 | 用户名 | 密码 | 说明 |
|---|---|---|---|
| 老板 | boss | boss123 | 全权限 |
| 管理人员 | manager | manager123 | 业务管理，默认不可看利润，可在「用户管理」配置 |
| 技术人员 | tech | tech123 | 图纸量与区域管理 |
| 现场项目经理 | pm | pm123 | 仅看自己负责项目，可见产值金额，不可见班组单价/结算/利润 |

种子示例项目：`滨江壹号院劳务分包工程`（2 家公司、1 号楼 1-10 层共 20 个区域、A/B 两个班组、6 名工人、合同单价 地面 32 元/㎡、抹灰 24 元/㎡、进度款 70%、竣工 20%、质保 5%/12 个月）。

## 三、页面与功能

1. **登录页**：4 个演示账号快速填充
2. **工作台大屏**：深色数据可视化指挥大屏，含核心指标卡、整体施工进度仪表盘、施工进度排行、产值/核定/收款对比、应收/欠付监控、实时预警中心、重点项目监控表，支持公司筛选、自动刷新、全屏展示（Esc 退出）与全屏大屏模式
3. **项目列表 / 新建项目**：基本信息 + 合同单价（工种可增删）+ 付款条款一页表单
4. **项目详情页签**：
   - 概览：合同、付款条款、合同变更/签证、项目指标
   - 区域与进度：楼栋-楼层-区域树、图纸总量、区域改量（必填原因并记日志）、进度/改量记录抽屉
   - 产值提报：月度固定自动汇总 / 节点手选区域，跳转提报单详情
   - 罚款/扣款：新增/编辑/删除项目罚款扣款，关联产值提报单，具体到班组和个人，填写原因；按班组、按个人汇总；在工程款中扣除（净核定 = 累计核定 − 罚款扣款）
   - 发票：录入（须核定后，累计开票超核定警告并要求备注）、软删除
   - 付款：录入（须开票后）、软删除，自动更新提报单状态（部分收款/已结清）
   - 班组工资：日工考勤录入（同步区域进度）、班组包干单价（仅老板/管理）、班组结算单、工资发放/借支
   - 垫付材料：向甲方索回标记、索回状态、计入利润成本
   - 文档：类型筛选、上传（图片自动压缩）、预览、下载、软删除、回收站恢复
   - 日志：项目操作日志（修改前后 JSON）
5. **进度提报（手机优化）**：大按钮表单，项目→区域→面积/百分比互算→班组→拍照上传→提交；375px 宽可用
6. **提报单详情**：明细、核定录入、附凭证上传、关联发票/收款、打印
7. **班组/工人管理 + 工人详情**：身份证脱敏展示、出勤与产值记录、工资历史
8. **结算单与工资发放**：按项目查看结算与录入工资/借支
9. **文档库**：按项目按类型筛选、回收站
10. **公司管理 / 用户管理 / 操作日志 / 利润报表**：公司筛选、角色与可看利润配置、日志多条件筛选、项目利润与公司汇总

## 四、核心业务规则实现要点

- **计价**：后端按区域工种匹配合同单价，`numeric` + `decimal.js`，不进行浮点金额计算
- **进度单位**：区域（楼栋→楼层→区域）；改量调用 `PUT /api/zones/:id/quantity`，`reason` 必填，写入 `zone_quantity_changes` 与 `audit_logs`
- **进度提报**：面积/百分比互算，必选班组；允许超过图纸总量但返回警告（建议改量或核对），照片上传后走 `sharp` 压缩
- **日工与包干不重复计成本**：日工考勤绑定区域时可填「同步完成面积」，生成 `progress_records` 并写入 `attendance_id` 标记；该进度计入区域完成率与对甲方产值，但在班组结算包干成本中排除，日工成本按 `days × daily_wage` 计算
- **月度提报**：汇总当月进度记录，自动扣除同期间已提报量，按合同单价生成明细；节点提报手动选区域和工程量
- **罚款/扣款与工程款扣除**：每笔扣款记录所属班组、责任人（工人或手工姓名）、扣款类型、金额、原因、日期，可关联具体产值提报单；项目净核定工程款 = 累计核定 − 罚款/扣款，应收/应付进度款/欠付/利润均按净核定工程款计算；提报单详情同步显示关联扣款与净核定金额，收款达到净核定金额时视为结清
- **状态流**：`submitted → approved → invoiced → partial_paid / paid`；开票在核定后，收款在开票后；累计开票超过累计核定需备注并警告放行
- **付款条款**：应付进度款 = 累计核定 × 进度款比例；欠付 = max(应付 − 累计收款, 0)；应收 = 累计核定 − 累计收款；质保金 = 合同预估额 × 质保金比例；到期日 = 竣工日期/预计竣工日期 + 质保月数
- **班组结算**：包干 = Σ(非日工进度量 × 班组包干单价)；日工 = Σ(出勤天数 × 日薪)；应得 = 包干 + 日工；未发余额 = 应得 − 已发工资 − 借支；已发超过应得时返回警告
- **权限**：老板全权限；管理人员业务权限 + `can_view_profit` 可配置利润；技术人员管理结构与改量；项目经理自动过滤 `manager_user_id = 当前用户`，请求班组单价/结算/利润返回 403
- **软删除**：项目、楼栋/楼层/区域、班组、工人、发票、收款、垫付、工资记录、文档等均以 `is_deleted` 标记；日志不可删除
- **审计日志**：中间件兜底记录所有写操作；关键操作在路由内记录操作人、IP、实体、动作、修改前后 JSON
- **对象存储预留**：`backend/src/utils/storage.ts` 定义 `StorageDriver` 接口，当前为本地磁盘实现

## 五、部署与备份

### 每日备份

```bash
# 手动执行
bash deploy/backup.sh

# crontab 示例：每天 02:30 备份数据库 + uploads，保留 14 天
30 2 * * * cd /opt/labor-erp && bash deploy/backup.sh >> /var/log/erp-backup.log 2>&1
```

备份脚本会生成 `backups/db_labor_erp_YYYYmmdd_HHMMSS.sql.gz` 与 `backups/uploads_YYYYmmdd_HHMMSS.tar.gz`，并自动清理 14 天前的旧备份；脚本末尾预留对象存储/异地备份命令注释。

### 恢复示例

```bash
gunzip -c backups/db_labor_erp_xxx.sql.gz | docker compose exec -T postgres psql -U erp -d labor_erp
docker compose exec -T app tar xzf - -C /app < backups/uploads_xxx.tar.gz
```

## 六、验收自查（已通过端到端测试）

本地使用 PGlite 兼容 PostgreSQL 协议完成 92 项 API 断言测试，覆盖：

1. 2 家公司、4 个角色账号；PM 只看到自己项目，访问他项目 403，班组单价/结算/利润接口 403
2. 项目合同地面 32 / 抹灰 24、进度 70%、质保 5%/12 个月
3. 1 号楼 1-10 层 20 个区域；A 班组报 1-5 层、B 班组报 6-10 层；累计产值 80000，包干成本 A=21000、B=20250
4. 日工 3 人 × 5 天 = 15 天 / 4500 元，同步区域进度 +10㎡，不重复计入包干成本
5. 月度提报 80320 → 核定 75000 → 开票 75000 → 部分收款 30000；应收 45000、应付进度款 52500、欠付 22500
6. 上传合同 PDF 与 2800×1600 完工照片，照片压缩为 1920×1097 JPEG（质量 80），提报单可查看凭证
7. 修改区域图纸总量 100→105，填写原因；改量记录与审计日志均可查到修改人、原因、前后值
8. 工资发放 10000 + 借支 2000 后未发余额 13500；超发返回警告；工作台与明细勾稽一致
9. 手机端进度提报页独立大按钮表单，375px 宽度可完成全流程

## 七、API 概览

统一前缀 `/api`，除 `/api/auth/login` 外均需 `Authorization: Bearer <token>`（文档预览/下载也支持 `?token=`）：

- `POST /auth/login`、`GET /auth/me`、`POST /auth/change-password`
- `GET/POST/PUT/DELETE /users`（boss）、`GET /users/options`（boss/manager）
- `GET/POST/PUT /companies`
- `GET/POST/PUT/DELETE /projects`、`GET /projects/:id`
- `GET/POST /projects/:id/contract`、`PUT /projects/:id/contract`、`POST /projects/:id/contract-changes`
- `GET /projects/:id/structure`、`GET/POST/PUT/DELETE /projects/:id/buildings|floors|zones`、`PUT /zones/:id/quantity`、`GET /zones/:id/quantity-changes`
- `POST /progress-records`、`GET /zones/:id/progress`、`GET /projects/:id/progress-records`
- `GET/POST /projects/:id/claims`、`GET /claims/:id`、`POST /claims/:id/approve`
- `GET/POST /projects/:id/deductions`、`PUT/DELETE /projects/:id/deductions/:did`（罚款/扣款，含按班组/按个人汇总）
- `GET/POST/DELETE /projects/:id/invoices`、`GET/POST/DELETE /projects/:id/payments`
- `GET/POST/PUT/DELETE /teams`、`GET/POST/PUT/DELETE /workers`、`GET /workers/:id`
- `GET/POST /projects/:id/team-rates`、`POST /attendance`、`GET /projects/:id/attendance`、`GET /projects/:id/team-settlement`
- `GET/POST/DELETE /projects/:id/wage-payments`
- `GET/POST/PUT/DELETE /projects/:id/material-advances`
- `POST /documents`（multipart）、`GET /projects/:id/documents`、`GET /documents/:id/download`、`DELETE /documents/:id`、`POST /documents/:id/restore`
- `GET /dashboard`、`GET /audit-logs`、`GET /reports/project-profit`（boss 或开启利润权限的 manager）
