<template>
  <div class="page" v-loading="loading">
    <div class="page-header">
      <div>
        <div class="action-row">
          <el-button text :icon="ArrowLeft" @click="$router.push('/projects')">返回</el-button>
          <h2 class="page-title">{{ project.name }}</h2>
          <el-tag v-if="project.status" :type="project.status === 'active' ? 'success' : 'info'">{{ STATUS_LABELS[project.status] }}</el-tag>
        </div>
        <div class="muted" style="margin-top:4px">
          {{ project.company_name }} · 甲方：{{ project.client_name || '-' }} · 地点：{{ project.location || '-' }} · 负责人：{{ project.manager_name || '-' }}
        </div>
      </div>
      <div class="action-row">
        <el-button type="success" :icon="EditPen" @click="$router.push({ path: '/progress/new', query: { project_id: id } })">进度提报</el-button>
        <el-button v-if="hasRole('boss','manager','pm')" :icon="Edit" @click="$router.push(`/projects/${id}/edit`)">编辑项目</el-button>
        <el-button :icon="Refresh" @click="reloadAll">刷新</el-button>
      </div>
    </div>

    <div class="stat-grid" style="margin-bottom:16px">
      <div class="stat-card"><div class="label">合同预估额（元）</div><div class="value">{{ fmtMoney(m.contract_amount) }}</div><div class="sub">变更 {{ fmtMoney(m.contract_change_amount) }}</div></div>
      <div class="stat-card"><div class="label">累计产值（元）</div><div class="value">{{ fmtMoney(m.output_value) }}</div><div class="sub">完成 {{ fmtMoney(m.completed_quantity) }} / {{ fmtMoney(m.total_quantity) }} ㎡</div></div>
      <div class="stat-card"><div class="label">累计提报 / 核定（元）</div><div class="value">{{ fmtMoney(m.claimed_total) }}</div><div class="sub">核定 {{ fmtMoney(m.approved_total) }}</div></div>
      <div class="stat-card"><div class="label">罚款/扣款（元）</div><div class="value" style="color:#dc2626">{{ fmtMoney(m.deductions_total) }}</div><div class="sub">净核定工程款 {{ fmtMoney(m.net_approved_total) }}</div></div>
      <div class="stat-card"><div class="label">累计开票 / 收款（元）</div><div class="value">{{ fmtMoney(m.invoiced_total) }}</div><div class="sub">已收 {{ fmtMoney(m.paid_total) }}</div></div>
      <div class="stat-card"><div class="label">应收（元）</div><div class="value" style="color:#dc2626">{{ fmtMoney(m.receivable) }}</div><div class="sub">应付进度款 {{ fmtMoney(m.payable) }} · 欠付 {{ fmtMoney(m.outstanding) }}</div></div>
      <div class="stat-card"><div class="label">质保金（元）</div><div class="value">{{ fmtMoney(m.warranty_amount) }}</div><div class="sub">到期 {{ m.warranty_expiry || '未设置' }}</div></div>
      <div class="stat-card"><div class="label">总体进度</div><div class="value">{{ m.progress_pct }}%</div><el-progress :percentage="Math.min(100, Number(m.progress_pct))" :show-text="false" :stroke-width="6" style="margin-top:6px" /></div>
    </div>

    <el-alert v-for="(w, i) in m.warnings" :key="i" :title="w" type="warning" show-icon :closable="false" style="margin-bottom:8px" />

    <div class="card">
      <el-tabs v-model="activeTab" @tab-change="onTabChange">
        <el-tab-pane label="概览" name="overview">
          <div class="two-col">
            <div>
              <div class="card-title">合同信息</div>
              <el-descriptions :column="2" border size="small" v-if="project.contract">
                <el-descriptions-item label="合同编号">{{ project.contract.contract_no || '-' }}</el-descriptions-item>
                <el-descriptions-item label="签订日期">{{ project.contract.signed_date || '-' }}</el-descriptions-item>
                <el-descriptions-item label="进度款比例">{{ project.contract.progress_pay_ratio }}%</el-descriptions-item>
                <el-descriptions-item label="竣工付款比例">{{ project.contract.completion_pay_ratio }}%</el-descriptions-item>
                <el-descriptions-item label="质保金比例">{{ project.contract.warranty_ratio }}%</el-descriptions-item>
                <el-descriptions-item label="质保期限">{{ project.contract.warranty_months }} 个月</el-descriptions-item>
                <el-descriptions-item label="开工日期">{{ project.start_date || '-' }}</el-descriptions-item>
                <el-descriptions-item label="预计竣工">{{ project.expected_end_date || '-' }}</el-descriptions-item>
                <el-descriptions-item label="实际竣工">{{ project.completion_date || '-' }}</el-descriptions-item>
                <el-descriptions-item label="备注" :span="2">{{ project.contract.note || '-' }}</el-descriptions-item>
              </el-descriptions>
              <el-empty v-else description="尚未录入合同" :image-size="60" />
              <div class="card-title" style="margin-top:16px">对甲方工种单价</div>
              <el-table :data="project.contract?.items || []" size="small" border>
                <el-table-column prop="work_type" label="工种" />
                <el-table-column label="单价（元/㎡）" align="right"><template #default="{ row }">{{ fmtMoney(row.unit_price) }}</template></el-table-column>
              </el-table>
            </div>
            <div>
              <div class="card-title">
                <span>合同变更 / 签证</span>
                <el-button v-if="hasRole('boss','manager','pm')" size="small" type="primary" :icon="Plus" @click="openChange">新增变更</el-button>
              </div>
              <el-table :data="project.contract?.changes || []" size="small" border empty-text="暂无变更记录">
                <el-table-column label="日期" width="95"><template #default="{ row }">{{ String(row.change_date).slice(0, 10) }}</template></el-table-column>
                <el-table-column prop="description" label="说明" min-width="120" />
                <el-table-column label="金额变更" width="100" align="right"><template #default="{ row }">{{ fmtMoney(row.amount_delta) }}</template></el-table-column>
                <el-table-column label="工程量变更" width="95" align="right"><template #default="{ row }">{{ fmtMoney(row.quantity_delta) }}</template></el-table-column>
              </el-table>
              <div class="card-title" style="margin-top:16px">项目文档快捷入口</div>
              <div class="action-row">
                <el-button size="small" @click="activeTab = 'documents'">查看文档（{{ docsCount }}）</el-button>
                <el-button size="small" @click="activeTab = 'structure'">区域与进度</el-button>
                <el-button size="small" @click="activeTab = 'claims'">产值提报</el-button>
              </div>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="区域与进度" name="structure">
          <StructureTab v-if="activeTab === 'structure'" :project-id="id" :contract-items="project.contract?.items || []" />
        </el-tab-pane>

        <el-tab-pane :label="`产值提报 (${claimsTotal})`" name="claims">
          <div class="action-row" style="margin-bottom:12px">
            <el-button v-if="hasRole('boss','manager','pm')" type="primary" :icon="Plus" @click="openClaim('monthly')">生成月度提报</el-button>
            <el-button v-if="hasRole('boss','manager','pm')" :icon="Plus" @click="openClaim('node')">节点提报</el-button>
            <span class="muted">状态流：提报 → 甲方核定 → 开票 → 收款</span>
          </div>
          <div class="table-wrap">
            <el-table :data="claims" size="small" stripe style="min-width: 900px" @row-click="(row) => $router.push(`/claims/${row.id}`)" class="clickable-row">
              <el-table-column prop="period_label" label="期间/节点" min-width="120" />
              <el-table-column label="类型" width="80"><template #default="{ row }">{{ row.claim_type === 'monthly' ? '月度' : '节点' }}</template></el-table-column>
              <el-table-column label="提报日期" width="105"><template #default="{ row }">{{ String(row.claim_date).slice(0, 10) }}</template></el-table-column>
              <el-table-column label="提报金额" width="115" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.claimed_amount) }}</span></template></el-table-column>
              <el-table-column label="核定金额" width="115" align="right"><template #default="{ row }">{{ row.approved_amount === null ? '-' : fmtMoney(row.approved_amount) }}</template></el-table-column>
              <el-table-column label="扣款" width="100" align="right"><template #default="{ row }"><span style="color:#dc2626">{{ fmtMoney(row.deduction_total) }}</span></template></el-table-column>
              <el-table-column label="净核定" width="115" align="right"><template #default="{ row }">{{ row.net_approved_amount === null ? '-' : fmtMoney(row.net_approved_amount) }}</template></el-table-column>
              <el-table-column label="已开票" width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.invoiced_total) }}</template></el-table-column>
              <el-table-column label="已收款" width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.paid_total) }}</template></el-table-column>
              <el-table-column label="状态" width="100"><template #default="{ row }"><el-tag size="small" :type="claimTag(row.status)">{{ CLAIM_STATUS_LABELS[row.status] }}</el-tag></template></el-table-column>
              <el-table-column label="操作" width="80" fixed="right"><template #default="{ row }"><el-button link type="primary" size="small" @click.stop="$router.push(`/claims/${row.id}`)">详情</el-button></template></el-table-column>
            </el-table>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:12px">
            <el-pagination v-model:current-page="claimsPage" :page-size="10" :total="claimsTotal" layout="total, prev, pager, next" @current-change="loadClaims" />
          </div>
        </el-tab-pane>

        <el-tab-pane label="罚款/扣款" name="deductions">
          <div class="action-row" style="margin-bottom:12px">
            <el-button v-if="hasRole('boss','manager','pm')" type="primary" :icon="Plus" @click="openDeduction()">新增罚款/扣款</el-button>
            <span class="muted">扣款记录具体到班组及个人，并在项目工程款中扣除（净核定 = 累计核定 − 罚款/扣款）</span>
          </div>
          <div class="stat-grid" style="margin-bottom:12px">
            <div class="stat-card"><div class="label">扣款合计（元）</div><div class="value" style="color:#dc2626">{{ fmtMoney(deductionsTotal) }}</div></div>
            <div class="stat-card"><div class="label">扣款笔数</div><div class="value">{{ deductionsAllCount }}</div></div>
            <div class="stat-card"><div class="label">涉及班组</div><div class="value">{{ deductionByTeam.length }}</div></div>
            <div class="stat-card"><div class="label">涉及个人</div><div class="value">{{ deductionByPerson.length }}</div></div>
          </div>
          <div class="table-wrap">
            <el-table :data="deductions" size="small" stripe v-loading="deductionsLoading" style="min-width: 1020px">
              <el-table-column label="扣款日期" width="105"><template #default="{ row }">{{ String(row.deduct_date).slice(0, 10) }}</template></el-table-column>
              <el-table-column label="关联提报单" width="120"><template #default="{ row }">{{ row.claim_period || '-' }}</template></el-table-column>
              <el-table-column prop="deduct_type" label="类型" width="105" />
              <el-table-column prop="team_name" label="班组" width="95" />
              <el-table-column label="责任人" width="95"><template #default="{ row }">{{ row.worker_name || row.person_name }}</template></el-table-column>
              <el-table-column label="扣款金额（元）" width="120" align="right"><template #default="{ row }"><span class="money" style="color:#dc2626">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
              <el-table-column prop="reason" label="扣款原因" min-width="180" show-overflow-tooltip />
              <el-table-column prop="note" label="备注" min-width="110" show-overflow-tooltip />
              <el-table-column prop="created_by_name" label="录入人" width="85" />
              <el-table-column label="操作" width="125" fixed="right" v-if="hasRole('boss','manager','pm')">
                <template #default="{ row }">
                  <el-button link type="primary" size="small" @click="openDeduction(row)">编辑</el-button>
                  <el-button link type="danger" size="small" @click="removeDeduction(row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:12px">
            <el-pagination v-model:current-page="deductionsPage" :page-size="10" :total="deductionsAllCount" layout="total, prev, pager, next" @current-change="loadDeductions" />
          </div>
          <div class="two-col section-gap">
            <div>
              <div class="card-title">按班组汇总</div>
              <el-table :data="deductionByTeam" size="small" border empty-text="暂无数据">
                <el-table-column prop="team_name" label="班组" />
                <el-table-column prop="count" label="笔数" width="70" align="right" />
                <el-table-column label="扣款金额（元）" align="right"><template #default="{ row }"><span style="color:#dc2626">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
              </el-table>
            </div>
            <div>
              <div class="card-title">按个人汇总</div>
              <el-table :data="deductionByPerson" size="small" border empty-text="暂无数据">
                <el-table-column prop="team_name" label="班组" width="95" />
                <el-table-column prop="person_name" label="责任人" />
                <el-table-column prop="count" label="笔数" width="65" align="right" />
                <el-table-column label="扣款金额（元）" align="right"><template #default="{ row }"><span style="color:#dc2626">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
              </el-table>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="发票" name="invoices">
          <div class="action-row" style="margin-bottom:12px">
            <el-button v-if="hasRole('boss','manager','pm')" type="primary" :icon="Plus" @click="openInvoice">录入发票</el-button>
            <span class="muted">开票须在甲方核定之后；累计开票超过累计核定时需填写备注</span>
          </div>
          <div class="table-wrap">
            <el-table :data="invoices" size="small" stripe style="min-width: 760px">
              <el-table-column prop="invoice_no" label="发票号" min-width="130" />
              <el-table-column label="开票日期" width="105"><template #default="{ row }">{{ String(row.invoice_date).slice(0, 10) }}</template></el-table-column>
              <el-table-column prop="company_name" label="开票公司" min-width="150" />
              <el-table-column prop="claim_period" label="关联提报单" width="120"><template #default="{ row }">{{ row.claim_period || '-' }}</template></el-table-column>
              <el-table-column label="金额" width="115" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
              <el-table-column label="税率" width="75" align="right"><template #default="{ row }">{{ row.tax_rate }}%</template></el-table-column>
              <el-table-column prop="note" label="备注" min-width="120" show-overflow-tooltip />
              <el-table-column label="操作" width="80" v-if="hasRole('boss','manager')"><template #default="{ row }"><el-button link type="danger" size="small" @click="removeInvoice(row)">删除</el-button></template></el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="付款" name="payments">
          <div class="action-row" style="margin-bottom:12px">
            <el-button v-if="hasRole('boss','manager','pm')" type="primary" :icon="Plus" @click="openPayment">录入甲方付款</el-button>
            <span class="muted">应收 = 累计核定 − 累计收款；应付进度款 = 累计核定 × 进度款比例</span>
          </div>
          <div class="table-wrap">
            <el-table :data="payments" size="small" stripe style="min-width: 700px">
              <el-table-column label="收款日期" width="105"><template #default="{ row }">{{ String(row.pay_date).slice(0, 10) }}</template></el-table-column>
              <el-table-column prop="claim_period" label="关联提报单" width="120"><template #default="{ row }">{{ row.claim_period || '-' }}</template></el-table-column>
              <el-table-column label="金额" width="115" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
              <el-table-column prop="method" label="方式" width="100" />
              <el-table-column prop="note" label="备注" min-width="130" show-overflow-tooltip />
              <el-table-column label="操作" width="80" v-if="hasRole('boss','manager')"><template #default="{ row }"><el-button link type="danger" size="small" @click="removePayment(row)">删除</el-button></template></el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="班组工资" name="labor">
          <LaborTab v-if="activeTab === 'labor'" :project-id="id" :contract-items="project.contract?.items || []" />
        </el-tab-pane>

        <el-tab-pane label="垫付材料" name="materials">
          <div class="action-row" style="margin-bottom:12px">
            <el-button v-if="hasRole('boss','manager','pm')" type="primary" :icon="Plus" @click="openMaterial()">录入垫付材料</el-button>
            <span class="muted">合计 {{ fmtMoney(materialsTotal) }} 元，待向甲方索回 {{ fmtMoney(materialsPending) }} 元</span>
          </div>
          <div class="table-wrap">
            <el-table :data="materials" size="small" stripe style="min-width: 820px">
              <el-table-column label="日期" width="105"><template #default="{ row }">{{ String(row.advance_date).slice(0, 10) }}</template></el-table-column>
              <el-table-column prop="item_name" label="材料/项目" min-width="140" />
              <el-table-column label="金额" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
              <el-table-column prop="payer" label="垫付人" width="95" />
              <el-table-column label="向甲方索回" width="95"><template #default="{ row }">{{ row.reclaimable ? '是' : '否' }}</template></el-table-column>
              <el-table-column label="索回状态" width="100"><template #default="{ row }"><el-tag size="small" :type="row.reclaimed ? 'success' : row.reclaimable ? 'warning' : 'info'">{{ row.reclaimed ? '已索回' : row.reclaimable ? '待索回' : '-' }}</el-tag></template></el-table-column>
              <el-table-column prop="note" label="备注" min-width="120" show-overflow-tooltip />
              <el-table-column label="操作" width="130" v-if="hasRole('boss','manager','pm')">
                <template #default="{ row }">
                  <el-button link type="primary" size="small" @click="openMaterial(row)">编辑</el-button>
                  <el-button v-if="hasRole('boss','manager')" link type="danger" size="small" @click="removeMaterial(row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="文档" name="documents">
          <DocumentsPanel v-if="activeTab === 'documents'" :project-id="id" :claims="claims" />
        </el-tab-pane>

        <el-tab-pane label="日志" name="audit">
          <div v-if="hasRole('boss','manager')">
            <div class="table-wrap">
              <el-table :data="auditItems" size="small" stripe v-loading="auditLoading" style="min-width: 760px">
                <el-table-column type="expand">
                  <template #default="{ row }">
                    <div class="two-col">
                      <div><div class="muted">修改前</div><pre class="json-box">{{ pretty(row.before_json) }}</pre></div>
                      <div><div class="muted">修改后</div><pre class="json-box">{{ pretty(row.after_json) }}</pre></div>
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="时间" width="150"><template #default="{ row }">{{ String(row.created_at).slice(0, 19).replace('T', ' ') }}</template></el-table-column>
                <el-table-column prop="user_name" label="操作人" width="95" />
                <el-table-column prop="action" label="动作" width="130" />
                <el-table-column prop="entity_type" label="实体" width="120" />
                <el-table-column prop="entity_id" label="ID" width="75" />
                <el-table-column prop="ip" label="IP" min-width="110" />
              </el-table>
            </div>
          </div>
          <el-alert v-else type="info" :closable="false" title="当前角色无操作日志查看权限" />
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 合同变更 -->
    <el-dialog v-model="changeDialog.visible" title="新增合同变更 / 签证" width="460px" append-to-body>
      <el-form label-width="95px">
        <el-form-item label="变更日期"><el-date-picker v-model="changeDialog.change_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="变更说明" required><el-input v-model="changeDialog.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="金额变更(元)"><el-input-number v-model="changeDialog.amount_delta" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="工程量变更(㎡)"><el-input-number v-model="changeDialog.quantity_delta" :precision="2" style="width:100%" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="changeDialog.visible = false">取消</el-button><el-button type="primary" @click="saveChange">保存</el-button></template>
    </el-dialog>

    <!-- 生成提报 -->
    <el-dialog v-model="claimDialog.visible" :title="claimDialog.claim_type === 'monthly' ? '生成月度提报' : '节点提报'" width="600px" append-to-body>
      <el-form label-width="95px">
        <el-form-item label="提报类型">
          <el-radio-group v-model="claimDialog.claim_type">
            <el-radio-button value="monthly">月度固定</el-radio-button>
            <el-radio-button value="node">节点（手动选区域）</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="claimDialog.claim_type === 'monthly'" label="提报月份" required>
          <el-date-picker v-model="claimDialog.period_label" type="month" value-format="YYYY-MM" style="width:100%" placeholder="选择月份" />
        </el-form-item>
        <el-form-item v-else label="节点名称" required><el-input v-model="claimDialog.period_label" placeholder="如：主体封顶节点" /></el-form-item>
        <el-form-item label="提报日期"><el-date-picker v-model="claimDialog.claim_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <template v-if="claimDialog.claim_type === 'node'">
          <div style="display:flex;justify-content:space-between;margin-bottom:6px"><strong>提报区域明细</strong><el-button size="small" :icon="Plus" @click="claimDialog.items.push({ zone_id: null, quantity: 0 })">添加区域</el-button></div>
          <div v-for="(it, idx) in claimDialog.items" :key="idx" style="display:flex;gap:8px;margin-bottom:8px">
            <el-select v-model="it.zone_id" filterable placeholder="选择区域" style="flex:1">
              <el-option v-for="z in structureZones" :key="z.id" :label="`${z.building_name || ''}/${z.floor_name || ''}/${z.name}（${z.work_type}）`" :value="z.id" />
            </el-select>
            <el-input-number v-model="it.quantity" :min="0" :precision="2" placeholder="工程量㎡" style="width:150px" />
            <el-button text type="danger" @click="claimDialog.items.splice(idx, 1)">删</el-button>
          </div>
          <div class="muted">金额由系统按合同单价自动计算</div>
        </template>
        <div v-else class="muted">系统将汇总该月全部进度记录（扣除已提报部分），按合同对甲方单价自动生成明细与金额。</div>
      </el-form>
      <template #footer><el-button @click="claimDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveClaim">生成提报单</el-button></template>
    </el-dialog>

    <!-- 发票 -->
    <el-dialog v-model="invoiceDialog.visible" title="录入发票" width="460px" append-to-body>
      <el-form label-width="90px">
        <el-form-item label="发票号" required><el-input v-model="invoiceDialog.invoice_no" /></el-form-item>
        <el-form-item label="开票日期" required><el-date-picker v-model="invoiceDialog.invoice_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="关联提报单">
          <el-select v-model="invoiceDialog.claim_id" clearable placeholder="选填（仅已核定提报单）" style="width:100%">
            <el-option v-for="c in approvedClaims" :key="c.id" :label="`${c.period_label}（核定 ${fmtMoney(c.approved_amount)}，已开票 ${fmtMoney(c.invoiced_total)}）`" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="开票金额" required><el-input-number v-model="invoiceDialog.amount" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="税率(%)"><el-input-number v-model="invoiceDialog.tax_rate" :min="0" :max="100" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="invoiceDialog.note" type="textarea" :rows="2" placeholder="累计开票超过核定时必填" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="invoiceDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveInvoice">保存</el-button></template>
    </el-dialog>

    <!-- 付款 -->
    <el-dialog v-model="paymentDialog.visible" title="录入甲方付款" width="460px" append-to-body>
      <el-form label-width="90px">
        <el-form-item label="关联提报单">
          <el-select v-model="paymentDialog.claim_id" clearable placeholder="选填（已开票提报单）" style="width:100%">
            <el-option v-for="c in invoicedClaims" :key="c.id" :label="`${c.period_label}（核定 ${fmtMoney(c.approved_amount)}，已收 ${fmtMoney(c.paid_total)}）`" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="收款日期" required><el-date-picker v-model="paymentDialog.pay_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="收款金额" required><el-input-number v-model="paymentDialog.amount" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="收款方式"><el-input v-model="paymentDialog.method" placeholder="银行转账/承兑/现金" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="paymentDialog.note" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="paymentDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="savePayment">保存</el-button></template>
    </el-dialog>

    <!-- 罚款/扣款 -->
    <el-dialog v-model="deductionDialog.visible" :title="deductionDialog.id ? '编辑罚款/扣款' : '新增罚款/扣款'" width="500px" append-to-body>
      <el-form label-width="100px">
        <el-form-item label="扣款日期"><el-date-picker v-model="deductionDialog.deduct_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="关联提报单">
          <el-select v-model="deductionDialog.claim_id" clearable placeholder="选填，可关联具体产值提报单" style="width:100%">
            <el-option v-for="c in claimOptions" :key="c.id" :label="`${c.period_label}（${CLAIM_STATUS_LABELS[c.status]}）`" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="扣款类型" required>
          <el-select v-model="deductionDialog.deduct_type" filterable allow-create style="width:100%">
            <el-option label="罚款/扣款" value="罚款/扣款" />
            <el-option label="安全罚款" value="安全罚款" />
            <el-option label="质量扣款" value="质量扣款" />
            <el-option label="进度罚款" value="进度罚款" />
            <el-option label="材料损耗" value="材料损耗" />
            <el-option label="其他" value="其他" />
          </el-select>
        </el-form-item>
        <el-form-item label="所属班组" required>
          <el-select v-model="deductionDialog.team_id" style="width:100%" @change="onDeductionTeamChange">
            <el-option v-for="t in teams" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="责任人（工人）">
          <el-select v-model="deductionDialog.worker_id" clearable filterable style="width:100%" placeholder="选择工人，或下方填写姓名" @change="onDeductionWorkerChange">
            <el-option v-for="w in deductionWorkers" :key="w.id" :label="w.name" :value="w.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="责任人姓名" required>
          <el-input v-model="deductionDialog.person_name" placeholder="选择工人后自动填充，也可手动填写" />
        </el-form-item>
        <el-form-item label="扣款金额(元)" required>
          <el-input-number v-model="deductionDialog.amount" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="扣款原因" required>
          <el-input v-model="deductionDialog.reason" type="textarea" :rows="3" placeholder="必填，写清楚具体原因" />
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="deductionDialog.note" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="deductionDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveDeduction">保存</el-button></template>
    </el-dialog>

    <!-- 垫付材料 -->
    <el-dialog v-model="materialDialog.visible" :title="materialDialog.id ? '编辑垫付材料' : '录入垫付材料'" width="460px" append-to-body>
      <el-form label-width="100px">
        <el-form-item label="日期"><el-date-picker v-model="materialDialog.advance_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="材料/项目" required><el-input v-model="materialDialog.item_name" /></el-form-item>
        <el-form-item label="金额(元)" required><el-input-number v-model="materialDialog.amount" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="垫付人"><el-input v-model="materialDialog.payer" /></el-form-item>
        <el-form-item label="向甲方索回"><el-switch v-model="materialDialog.reclaimable" /></el-form-item>
        <el-form-item label="已索回"><el-switch v-model="materialDialog.reclaimed" :disabled="!materialDialog.reclaimable" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="materialDialog.note" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="materialDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveMaterial">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { ArrowLeft, Edit, EditPen, Plus, Refresh } from '@element-plus/icons-vue';
import api, { fmtMoney, STATUS_LABELS, CLAIM_STATUS_LABELS, DOC_TYPE_LABELS } from '../api/http';
import { hasRole } from '../stores/auth';
import StructureTab from '../components/StructureTab.vue';
import LaborTab from '../components/LaborTab.vue';
import DocumentsPanel from '../components/DocumentsPanel.vue';

const route = useRoute();
const router = useRouter();
const id = Number(route.params.id);
const loading = ref(false);
const saving = ref(false);
const project = ref<any>({});
const validTabs = ['overview', 'structure', 'claims', 'deductions', 'invoices', 'payments', 'labor', 'materials', 'documents', 'audit'];
const activeTab = ref(typeof route.query.tab === 'string' && validTabs.includes(route.query.tab) ? route.query.tab : 'overview');
const m = computed<any>(() => project.value.metrics || {});
const docsCount = ref(0);

const claims = ref<any[]>([]);
const claimOptions = ref<any[]>([]);
const claimsTotal = ref(0);
const claimsPage = ref(1);
const structureZones = ref<any[]>([]);
const invoices = ref<any[]>([]);
const payments = ref<any[]>([]);
const materials = ref<any[]>([]);
const materialsTotal = ref('0.00');
const materialsPending = ref('0.00');
const deductions = ref<any[]>([]);
const deductionsTotal = ref('0.00');
const deductionsAllCount = ref(0);
const deductionByTeam = ref<any[]>([]);
const deductionByPerson = ref<any[]>([]);
const deductionsPage = ref(1);
const deductionsLoading = ref(false);
const teams = ref<any[]>([]);
const deductionWorkers = ref<any[]>([]);
const auditItems = ref<any[]>([]);
const auditLoading = ref(false);

const approvedClaims = computed(() => claims.value.filter((c) => c.status !== 'submitted'));
const invoicedClaims = computed(() => claims.value.filter((c) => ['invoiced', 'partial_paid', 'paid'].includes(c.status)));

const changeDialog = reactive<any>({ visible: false, change_date: new Date().toISOString().slice(0, 10), description: '', amount_delta: 0, quantity_delta: 0 });
const claimDialog = reactive<any>({ visible: false, claim_type: 'monthly', period_label: '', claim_date: new Date().toISOString().slice(0, 10), items: [] });
const invoiceDialog = reactive<any>({ visible: false, invoice_no: '', invoice_date: new Date().toISOString().slice(0, 10), claim_id: null, amount: 0, tax_rate: 9, note: '' });
const paymentDialog = reactive<any>({ visible: false, claim_id: null, pay_date: new Date().toISOString().slice(0, 10), amount: 0, method: '银行转账', note: '' });
const materialDialog = reactive<any>({ visible: false, id: null, advance_date: new Date().toISOString().slice(0, 10), item_name: '', amount: 0, payer: '', reclaimable: false, reclaimed: false, note: '' });
const deductionDialog = reactive<any>({ visible: false, id: null, deduct_date: new Date().toISOString().slice(0, 10), claim_id: null, deduct_type: '罚款/扣款', team_id: null, worker_id: null, person_name: '', amount: 0, reason: '', note: '' });

function claimTag(status: string) {
  return ({ submitted: 'warning', approved: 'primary', invoiced: 'info', partial_paid: 'warning', paid: 'success' } as any)[status] || 'info';
}
function pretty(v: any) {
  if (v === null || v === undefined) return '-';
  try { return JSON.stringify(typeof v === 'string' ? JSON.parse(v) : v, null, 2); } catch { return String(v); }
}

async function loadProject() {
  const res = await api.get(`/projects/${id}`);
  project.value = res.data;
  const d = await api.get(`/projects/${id}/documents`, { params: { pageSize: 1 } }).catch(() => null);
  if (d) docsCount.value = d.data.total;
}

async function loadClaims() {
  const res = await api.get(`/projects/${id}/claims`, { params: { page: claimsPage.value, pageSize: 10 } });
  claims.value = res.data.items;
  claimsTotal.value = res.data.total;
}
async function loadStructureZones() {
  const res = await api.get(`/projects/${id}/structure`);
  const list: any[] = [];
  for (const b of res.data.buildings || []) for (const f of b.floors || []) for (const z of f.zones || []) {
    list.push({ ...z, building_name: b.name, floor_name: f.name });
  }
  structureZones.value = list;
}
async function loadInvoices() {
  const res = await api.get(`/projects/${id}/invoices`, { params: { pageSize: 100 } });
  invoices.value = res.data.items;
}
async function loadPayments() {
  const res = await api.get(`/projects/${id}/payments`, { params: { pageSize: 100 } });
  payments.value = res.data.items;
}
async function loadMaterials() {
  const res = await api.get(`/projects/${id}/material-advances`, { params: { pageSize: 100 } });
  materials.value = res.data.items;
  materialsTotal.value = res.data.total_amount;
  materialsPending.value = res.data.pending_reclaim;
}
async function loadDeductions() {
  deductionsLoading.value = true;
  try {
    const res = await api.get(`/projects/${id}/deductions`, { params: { page: deductionsPage.value, pageSize: 10 } });
    deductions.value = res.data.items;
    deductionsTotal.value = res.data.total_amount;
    deductionsAllCount.value = res.data.total;
    deductionByTeam.value = res.data.by_team;
    deductionByPerson.value = res.data.by_person;
  } finally {
    deductionsLoading.value = false;
  }
}
async function ensureTeams() {
  if (!teams.value.length) {
    const res = await api.get('/teams', { params: { pageSize: 200 } });
    teams.value = res.data.items;
  }
}
async function loadAudit() {
  if (!hasRole('boss', 'manager')) return;
  auditLoading.value = true;
  try {
    const res = await api.get('/audit-logs', { params: { project_id: id, pageSize: 50 } });
    auditItems.value = res.data.items;
  } finally {
    auditLoading.value = false;
  }
}

async function reloadAll() {
  loading.value = true;
  try {
    await loadProject();
    await Promise.all([loadClaims(), loadStructureZones()]);
    if (activeTab.value === 'deductions') await loadDeductions();
    if (activeTab.value === 'invoices') await loadInvoices();
    if (activeTab.value === 'payments') await loadPayments();
    if (activeTab.value === 'materials') await loadMaterials();
    if (activeTab.value === 'audit') await loadAudit();
  } finally {
    loading.value = false;
  }
}

async function onTabChange(tab: string) {
  if (tab === 'claims') await loadClaims();
  if (tab === 'deductions') await loadDeductions();
  if (tab === 'invoices') await loadInvoices();
  if (tab === 'payments') await loadPayments();
  if (tab === 'materials') await loadMaterials();
  if (tab === 'audit') await loadAudit();
}

function openChange() {
  Object.assign(changeDialog, { visible: true, change_date: new Date().toISOString().slice(0, 10), description: '', amount_delta: 0, quantity_delta: 0 });
}
async function saveChange() {
  if (!changeDialog.description.trim()) return ElMessage.warning('请填写变更说明');
  await api.post(`/projects/${id}/contract-changes`, changeDialog);
  ElMessage.success('变更已记录');
  changeDialog.visible = false;
  await reloadAll();
}

function openClaim(type: string) {
  claimDialog.claim_type = type;
  claimDialog.period_label = '';
  claimDialog.claim_date = new Date().toISOString().slice(0, 10);
  claimDialog.items = [{ zone_id: null, quantity: 0 }];
  claimDialog.visible = true;
}
async function saveClaim() {
  if (!claimDialog.period_label) return ElMessage.warning('请填写提报月份/节点名称');
  const payload: any = { claim_type: claimDialog.claim_type, period_label: claimDialog.period_label, claim_date: claimDialog.claim_date };
  if (claimDialog.claim_type === 'node') {
    const items = claimDialog.items.filter((i: any) => i.zone_id && Number(i.quantity) > 0);
    if (!items.length) return ElMessage.warning('请添加区域和工程量');
    payload.items = items;
  }
  saving.value = true;
  try {
    const res = await api.post(`/projects/${id}/claims`, payload);
    ElMessage.success('提报单已生成');
    claimDialog.visible = false;
    router.push(`/claims/${res.data.id}`);
  } finally {
    saving.value = false;
  }
}

function openInvoice() {
  Object.assign(invoiceDialog, { visible: true, invoice_no: '', invoice_date: new Date().toISOString().slice(0, 10), claim_id: null, amount: 0, tax_rate: 9, note: '' });
}
async function saveInvoice() {
  if (!invoiceDialog.invoice_no || !invoiceDialog.invoice_date || !invoiceDialog.amount) return ElMessage.warning('请填写发票号、日期和金额');
  saving.value = true;
  try {
    const res = await api.post(`/projects/${id}/invoices`, invoiceDialog);
    if (res.data.warning) ElMessage.warning(res.data.warning);
    else ElMessage.success('发票已录入');
    invoiceDialog.visible = false;
    await Promise.all([loadInvoices(), loadClaims(), loadProject()]);
  } finally { saving.value = false; }
}
async function removeInvoice(row: any) {
  await ElMessageBox.confirm('确认删除该发票记录？（软删除）', '删除确认', { type: 'warning' });
  await api.delete(`/projects/${id}/invoices/${row.id}`);
  ElMessage.success('已删除');
  await Promise.all([loadInvoices(), loadProject()]);
}

function openPayment() {
  Object.assign(paymentDialog, { visible: true, claim_id: null, pay_date: new Date().toISOString().slice(0, 10), amount: 0, method: '银行转账', note: '' });
}
async function savePayment() {
  if (!paymentDialog.pay_date || !paymentDialog.amount) return ElMessage.warning('请填写收款日期和金额');
  saving.value = true;
  try {
    const res = await api.post(`/projects/${id}/payments`, paymentDialog);
    if (res.data.warning) ElMessage.warning(res.data.warning);
    else ElMessage.success('收款已录入');
    paymentDialog.visible = false;
    await Promise.all([loadPayments(), loadClaims(), loadProject()]);
  } finally { saving.value = false; }
}
async function removePayment(row: any) {
  await ElMessageBox.confirm('确认删除该收款记录？（软删除）', '删除确认', { type: 'warning' });
  await api.delete(`/projects/${id}/payments/${row.id}`);
  ElMessage.success('已删除');
  await Promise.all([loadPayments(), loadClaims(), loadProject()]);
}

function openMaterial(row?: any) {
  Object.assign(materialDialog, {
    visible: true, id: row?.id || null,
    advance_date: row?.advance_date ? String(row.advance_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
    item_name: row?.item_name || '', amount: row ? Number(row.amount) : 0, payer: row?.payer || '',
    reclaimable: !!row?.reclaimable, reclaimed: !!row?.reclaimed, note: row?.note || '',
  });
}
async function saveMaterial() {
  if (!materialDialog.item_name.trim()) return ElMessage.warning('请填写材料/项目名称');
  saving.value = true;
  try {
    if (materialDialog.id) await api.put(`/projects/${id}/material-advances/${materialDialog.id}`, materialDialog);
    else await api.post(`/projects/${id}/material-advances`, materialDialog);
    ElMessage.success('已保存');
    materialDialog.visible = false;
    await Promise.all([loadMaterials(), loadProject()]);
  } finally { saving.value = false; }
}
async function removeMaterial(row: any) {
  await ElMessageBox.confirm('确认删除该垫付记录？（软删除）', '删除确认', { type: 'warning' });
  await api.delete(`/projects/${id}/material-advances/${row.id}`);
  ElMessage.success('已删除');
  await loadMaterials();
}

async function loadDeductionWorkers(teamId: number) {
  if (!teamId) { deductionWorkers.value = []; return; }
  const res = await api.get('/workers', { params: { team_id: teamId, pageSize: 200 } });
  deductionWorkers.value = res.data.items;
}
async function onDeductionTeamChange(teamId: number) {
  deductionDialog.worker_id = null;
  deductionDialog.person_name = '';
  await loadDeductionWorkers(teamId);
}
function onDeductionWorkerChange(workerId: number) {
  const w = deductionWorkers.value.find((x) => x.id === workerId);
  if (w) deductionDialog.person_name = w.name;
}
async function openDeduction(row?: any) {
  await ensureTeams();
  const allClaims = await api.get(`/projects/${id}/claims`, { params: { pageSize: 200 } });
  claimOptions.value = allClaims.data.items;
  Object.assign(deductionDialog, {
    visible: true, id: row?.id || null,
    deduct_date: row?.deduct_date ? String(row.deduct_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
    claim_id: row?.claim_id || null,
    deduct_type: row?.deduct_type || '罚款/扣款',
    team_id: row?.team_id || null,
    worker_id: row?.worker_id || null,
    person_name: row?.person_name || row?.worker_name || '',
    amount: row ? Number(row.amount) : 0,
    reason: row?.reason || '',
    note: row?.note || '',
  });
  deductionWorkers.value = [];
  if (deductionDialog.team_id) await loadDeductionWorkers(deductionDialog.team_id);
  if (!deductionDialog.person_name && deductionDialog.worker_id) {
    const w = deductionWorkers.value.find((x) => x.id === deductionDialog.worker_id);
    if (w) deductionDialog.person_name = w.name;
  }
}
async function saveDeduction() {
  if (!deductionDialog.team_id) return ElMessage.warning('请选择所属班组');
  if (!deductionDialog.person_name || !deductionDialog.person_name.trim()) return ElMessage.warning('请选择责任人或填写责任人姓名');
  if (!deductionDialog.amount || Number(deductionDialog.amount) <= 0) return ElMessage.warning('请输入扣款金额');
  if (!deductionDialog.reason || !deductionDialog.reason.trim()) return ElMessage.warning('请填写扣款原因');
  saving.value = true;
  try {
    const payload = { ...deductionDialog };
    if (payload.worker_id) {
      const w = deductionWorkers.value.find((x) => x.id === payload.worker_id);
      if (w) payload.person_name = w.name;
    }
    if (payload.id) await api.put(`/projects/${id}/deductions/${payload.id}`, payload);
    else await api.post(`/projects/${id}/deductions`, payload);
    ElMessage.success('已保存，已在工程款中扣除并记入日志');
    deductionDialog.visible = false;
    await Promise.all([loadDeductions(), loadClaims(), loadProject()]);
  } finally {
    saving.value = false;
  }
}
async function removeDeduction(row: any) {
  await ElMessageBox.confirm(`确认删除对「${row.team_name} / ${row.worker_name || row.person_name}」的扣款 ${fmtMoney(row.amount)} 元？（软删除）`, '删除确认', { type: 'warning' });
  await api.delete(`/projects/${id}/deductions/${row.id}`);
  ElMessage.success('已删除，工程款已同步恢复');
  await Promise.all([loadDeductions(), loadClaims(), loadProject()]);
}

onMounted(reloadAll);
</script>

<style scoped>
.json-box { background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px; max-height: 260px; overflow: auto; font-size: 12px; white-space: pre-wrap; word-break: break-all; }
</style>
