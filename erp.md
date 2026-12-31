# 劳务工程项目管理 ERP — 开发执行规格书

> 本文档供开发 Agent 直接执行。业务背景见《劳务工程ERP-详细设计文档.md》，本文档是其可执行版本：技术选型、数据库表结构、API、页面、权限、验收标准全部定死，开发时不要自行更改业务规则；有歧义处按本文档默认规则实现。

版本：v1.0（2026-12-31）
阶段：第一期核心链路 Demo，跑通后迭代

---

## 一、业务一句话

混凝土地面与内墙抹灰劳务公司（2-3 家签约公司共用一个系统），管理多个工地项目：
中标建档 → 合同（单价/付款条款）→ 按图纸划分楼栋/楼层/区域及总量 → 现场提报区域完成进度 → 产值提报（月度+节点）→ 甲方核定 → 开票 → 甲方付款；成本端管班组包干/日工结算与工人工资；合同与凭证文档上传；全操作日志。

## 二、技术选型（定死）

- 前端：Vue 3 + Vite + Element Plus，响应式布局（手机/平板/电脑），手机端进度提报页单独优化为大按钮表单
- 后端：Node.js + Express（或 NestJS，二选一，默认 Express + TypeScript）
- 数据库：PostgreSQL（金额用 numeric(14,2)，面积 numeric(12,2)）
- 文件存储：服务器本地磁盘目录 `uploads/`（预留对象存储接口层），图片上传后用 sharp 压缩：长边 ≤1920px，JPEG 质量 80
- 鉴权：JWT，密码 bcrypt；角色权限中间件
- 部署：Docker Compose（app + postgres + nginx 反代 HTTPS），云服务器由甲方自备
- 日志：后端中间件统一记录写操作到 audit_logs 表

## 三、核心业务规则（不可更改）

1. 计价：按平方米单价 × 工程量。工种单价项目级自定义，默认两项：混凝土地面、内墙抹灰，可增删。
2. 进度单位是「区域」不是工序：楼栋 → 楼层 → 区域，区域全部工序干完才算完成。区域总量来自图纸，可后期修改，修改必填原因并记日志。
3. 进度提报：填完成面积或完成百分比（二选一，系统互算），必须选施工班组，可附照片。
4. 产值提报两种：月度固定（按月汇总完成量生成）、节点（手动选区域生成）。状态流：`submitted → approved（甲方核定，录核定金额）→ invoiced → paid（部分/全部）`。
5. 开票在甲方核定之后；累计开票 > 累计核定时警告但允许（需填备注）。
6. 付款条款建项目时录入：进度款比例、竣工付款比例、质保金比例、质保期限（月）。系统算应付、欠付、质保金到期日。
7. 班组结算两种模式：
   - 包干：班组单价（元/㎡）× 完成量。班组单价可与对甲方单价不同。
   - 日工：不好干的活（小房间多等）不设难度系数，工人日薪 × 出勤天数；该区域完成量照常计入进度与对甲方产值，出勤记录绑定区域。
8. 工资：应得（包干产值+日工）− 已发 − 借支 = 未发余额，绑定项目。已发 > 应得时警告。
9. 公司不分系统：项目字段 `company_id` 标明签约公司，报表可按公司筛选。
10. 权限：老板全权限；管理人员管业务不见利润汇总（可配置）；技术人员管图纸量与区域；现场项目经理只看自己项目、可见产值金额、不可见班组单价与利润。
11. 文档：合同/协议/签证/图纸/核定单/发票照片/完工照片上传，挂项目或提报单；图片自动压缩；删除为软删除；上传下载删除记日志。
12. 垫付材料：挂项目，标记是否向甲方索回及索回状态，计入项目成本。
13. 所有写操作记审计日志：操作人、时间、实体、动作、修改前 JSON、修改后 JSON。

## 四、数据库表结构

```sql
companies(id, name, created_at)
users(id, username, password_hash, real_name, role, -- boss/manager/technician/pm
      is_active, created_at)
projects(id, name, location, client_name, company_id FK, manager_user_id FK,
         status, -- bidding/active/completed/settling/closed
         start_date, expected_end_date, created_at)
contracts(id, project_id FK, contract_no, signed_date,
          progress_pay_ratio, completion_pay_ratio,
          warranty_ratio, warranty_months, note)
contract_items(id, contract_id FK, work_type, -- 混凝土地面/内墙抹灰/自定义
               unit_price)  -- 对甲方单价 元/㎡
contract_changes(id, contract_id FK, change_date, description,
                 amount_delta, quantity_delta, created_by)
buildings(id, project_id FK, name)
floors(id, building_id FK, name, sort)
zones(id, floor_id FK, name, total_quantity, -- 图纸总量 ㎡
      work_type, team_id FK NULL)
zone_quantity_changes(id, zone_id FK, old_quantity, new_quantity, reason, created_by, created_at)
teams(id, name, leader_name, phone)
workers(id, team_id FK, name, id_card, work_type, daily_wage, entry_date, leave_date)
team_rates(id, project_id FK, team_id FK, work_type, unit_price) -- 班组包干单价
progress_records(id, zone_id FK, team_id FK, record_date,
                 completed_quantity, -- 本次完成 ㎡
                 reporter_user_id FK, note)
output_claims(id, project_id FK, claim_type, -- monthly/node
              period_label, claim_date, claimed_amount,
              approved_amount NULL, approved_date NULL,
              status) -- submitted/approved/invoiced/paid/partial_paid
output_claim_items(id, claim_id FK, zone_id FK, quantity, unit_price, amount)
invoices(id, project_id FK, claim_id FK NULL, invoice_no, invoice_date,
         amount, tax_rate, company_id FK)
payments(id, project_id FK, claim_id FK NULL, pay_date, amount, method, note)
attendance(id, worker_id FK, project_id FK, zone_id FK NULL,
           work_date, days numeric(4,2), daily_wage)
wage_payments(id, project_id FK, team_id FK, worker_id FK NULL,
              pay_date, amount, pay_type, -- wage/advance 工资/借支
              method, handler_user_id FK, note)
material_advances(id, project_id FK, advance_date, item_name, amount,
                  payer, reclaimable bool, reclaimed bool, note)
documents(id, project_id FK, claim_id FK NULL, zone_id FK NULL,
          doc_type, -- contract/agreement/change/drawing/approval/invoice/photo/other
          file_name, file_path, file_size, mime_type,
          uploaded_by FK, is_deleted bool, created_at)
audit_logs(id, user_id FK, action, entity_type, entity_id,
           before_json, after_json, ip, created_at)
```

派生计算（后端统一实现，前端不算钱）：
- 区域累计完成 = SUM(progress_records.completed_quantity)；完成率 = 累计/总量
- 项目累计产值 = SUM(完成量 × 对应工种对甲方单价)
- 累计提报/核定/开票/收款、应收 = 累计核定 − 累计收款
- 班组应得 = SUM(包干完成量 × 班组单价) + SUM(attendance.days × daily_wage)
- 质保金 = 合同预估额 × warranty_ratio；到期日 = 竣工日期 + warranty_months

## 五、API 清单（REST，前缀 /api）

```
POST /auth/login
GET/POST/PUT/DELETE /users            （boss）
GET/POST /companies
GET/POST/PUT /projects                GET /projects/:id（全景指标）
POST /projects/:id/contract           PUT 同
POST /projects/:id/contract-changes
GET/POST/PUT/DELETE /projects/:id/buildings|floors|zones
PUT /zones/:id/quantity               （改图纸量，必填 reason）
POST /progress-records                GET /zones/:id/progress
GET/POST /projects/:id/claims         POST /claims/:id/approve（录核定）
GET/POST /projects/:id/invoices
GET/POST /projects/:id/payments
GET/POST/PUT /teams  /workers
POST /projects/:id/team-rates
POST /attendance
GET /projects/:id/team-settlement     （班组结算单）
GET/POST /projects/:id/wage-payments
GET/POST/PUT /projects/:id/material-advances
POST /documents（multipart） GET /projects/:id/documents DELETE /documents/:id（软删）
GET /dashboard                        （大盘汇总+预警）
GET /audit-logs                       （筛选：user/project/时间/动作）
GET /reports/project-profit           （boss/manager）
```

权限中间件：按 role 拦截；pm 角色自动加 `manager_user_id = 当前用户` 过滤；pm 请求班组单价/利润接口返回 403。

## 六、页面清单

1. 登录页
2. 工作台：项目一览表（合同额/累计产值/提报/核定/开票/收款/应收/进度%）+ 预警（欠付、质保金到期、提报未核定）+ 公司筛选
3. 项目列表 / 新建项目（基本信息+合同单价+付款条款一页表单）
4. 项目详情（页签）：概览 / 区域与进度 / 产值提报 / 发票 / 付款 / 班组工资 / 垫付 / 文档 / 日志
5. 区域管理：楼栋-楼层-区域树，录总量，改量填原因
6. 进度提报（手机优化）：选区域 → 面积或百分比 → 选班组 → 拍照上传 → 提交
7. 提报单详情：明细、核定录入、附凭证、打印
8. 班组/工人管理、工人详情（哪天在哪创造多少产值、工资历史）
9. 结算单、工资发放/借支录入
10. 文档库：按类型筛选、预览、下载、回收站
11. 用户管理、操作日志查询
12. 报表：项目利润简表、公司汇总

## 七、验收标准（Demo 必须跑通）

1. 建 2 家公司、4 个角色账号；pm 登录只看到自己项目，看不到班组单价
2. 建项目：录地面/抹灰单价、付款条款（进度 70%、质保 5%/12 个月）
3. 建 1 号楼 1-10 层区域并录图纸总量；A 班组报 1-5 层完成、B 班组报 6-10 层完成，产值与班组归属正确
4. 日工：录 3 名工人某区域出勤 5 天，工资应得正确，区域进度同步增加
5. 月度提报生成提报单 → 录甲方核定（金额小于提报）→ 开票 → 录部分付款，应收与欠付计算正确
6. 上传合同 PDF 与完工照片，照片被压缩，提报单可查看凭证
7. 修改某区域图纸总量，日志中能查到修改人、原因、前后值
8. 工资发放后未发余额正确；工作台数字与各明细勾稽一致
9. 手机浏览器（375px 宽）可完成进度提报全流程

## 八、开发顺序

1. 脚手架 + 数据库迁移 + 鉴权权限 + 审计日志中间件
2. 公司/用户/项目/合同
3. 区域树 + 进度提报（含照片压缩上传）
4. 提报/核定/发票/付款 + 工作台
5. 班组/工人/考勤/结算/工资
6. 文档库 + 垫付 + 报表
7. Docker Compose 部署脚本 + 备份脚本（pg_dump 每日 + uploads 打包）

## 九、注意事项

- 金额与面积全程 numeric，前端展示保留 2 位小数，禁止浮点计算金额
- 删除一律软删除（is_deleted），日志不可删
- 身份证号前端脱敏（前 6 后 4），接口按角色返回
- 所有列表分页；所有表单校验在后端再做一遍
- 种子数据：预置 2 家公司、4 个角色测试账号、1 个示例项目（含区域与班组），方便验收
