<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">结算单与工资发放</h2>
        <div class="muted">班组包干 + 日工结算，工资发放/借支统一管理</div>
      </div>
      <el-select v-model="projectId" placeholder="选择项目" filterable style="width:260px" @change="loadAll">
        <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
      </el-select>
    </div>

    <div v-if="!projectId" class="card"><el-empty description="请先选择项目" /></div>

    <template v-else>
      <div class="card" v-if="hasRole('boss','manager')" v-loading="loading">
        <div class="card-title"><span>班组结算单</span><el-button size="small" :icon="Refresh" @click="loadSettlement">刷新</el-button></div>
        <div class="stat-grid" style="margin-bottom:12px">
          <div class="stat-card"><div class="label">应得合计</div><div class="value">{{ fmtMoney(settlement.totals?.total_due) }}</div></div>
          <div class="stat-card"><div class="label">已发工资</div><div class="value">{{ fmtMoney(settlement.totals?.wage_paid) }}</div></div>
          <div class="stat-card"><div class="label">借支</div><div class="value">{{ fmtMoney(settlement.totals?.advance) }}</div></div>
          <div class="stat-card"><div class="label">未发余额</div><div class="value" style="color:#dc2626">{{ fmtMoney(settlement.totals?.unpaid_balance) }}</div></div>
        </div>
        <div class="table-wrap">
          <el-table :data="settlement.items" size="small" stripe style="min-width: 1000px">
            <el-table-column prop="team_name" label="班组" width="100" fixed />
            <el-table-column label="包干量(㎡)" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.package_quantity) }}</template></el-table-column>
            <el-table-column label="包干金额" width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.package_amount) }}</template></el-table-column>
            <el-table-column label="日工天数" width="85" align="right"><template #default="{ row }">{{ row.day_days }}</template></el-table-column>
            <el-table-column label="日工金额" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.day_amount) }}</template></el-table-column>
            <el-table-column label="应得合计" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.total_due) }}</span></template></el-table-column>
            <el-table-column label="已发" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.wage_paid) }}</template></el-table-column>
            <el-table-column label="借支" width="95" align="right"><template #default="{ row }">{{ fmtMoney(row.advance) }}</template></el-table-column>
            <el-table-column label="未发余额" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.unpaid_balance) }}</span></template></el-table-column>
            <el-table-column label="明细/提醒" min-width="200">
              <template #default="{ row }">
                <div v-for="(d, i) in row.package_details" :key="i" class="muted">{{ d.work_type }} {{ fmtMoney(d.quantity) }}㎡ × {{ d.unit_price ?? '未设单价' }} = {{ fmtMoney(d.amount) }}</div>
                <el-tag v-for="(w, i) in row.warnings" :key="i" type="danger" size="small" style="margin-top:4px;white-space:normal;height:auto">{{ w }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
      <el-alert v-else type="info" :closable="false" show-icon title="当前角色可录入工资/借支，班组单价与利润结算仅老板/管理人员可见" style="margin-bottom:16px" />

      <div class="card">
        <div class="card-title">
          <span>工资发放 / 借支记录</span>
          <el-button v-if="hasRole('boss','manager','pm')" type="primary" size="small" :icon="Plus" @click="openWage">录入发放/借支</el-button>
        </div>
        <div class="table-wrap">
          <el-table :data="wages" size="small" stripe style="min-width: 760px">
            <el-table-column label="日期" width="105"><template #default="{ row }">{{ String(row.pay_date).slice(0, 10) }}</template></el-table-column>
            <el-table-column prop="team_name" label="班组" width="100" />
            <el-table-column prop="worker_name" label="工人" width="90"><template #default="{ row }">{{ row.worker_name || '-' }}</template></el-table-column>
            <el-table-column label="类型" width="80"><template #default="{ row }"><el-tag size="small" :type="row.pay_type === 'wage' ? 'success' : 'warning'">{{ row.pay_type === 'wage' ? '工资' : '借支' }}</el-tag></template></el-table-column>
            <el-table-column label="金额" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
            <el-table-column prop="method" label="方式" width="90" />
            <el-table-column prop="handler_name" label="经手人" width="90" />
            <el-table-column prop="note" label="备注" min-width="130" show-overflow-tooltip />
            <el-table-column label="操作" width="80" v-if="hasRole('boss','manager')">
              <template #default="{ row }"><el-button link type="danger" size="small" @click="removeWage(row)">删除</el-button></template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </template>

    <el-dialog v-model="wageDialog.visible" title="录入工资发放 / 借支" width="470px" append-to-body>
      <el-form label-width="95px">
        <el-form-item label="类型" required>
          <el-radio-group v-model="wageDialog.pay_type">
            <el-radio-button value="wage">工资发放</el-radio-button>
            <el-radio-button value="advance">借支</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="班组" required>
          <el-select v-model="wageDialog.team_id" style="width:100%" @change="onTeamChange">
            <el-option v-for="t in teams" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="工人（选填）">
          <el-select v-model="wageDialog.worker_id" clearable filterable style="width:100%" placeholder="不选则记到班组">
            <el-option v-for="w in workers" :key="w.id" :label="w.name" :value="w.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="日期" required><el-date-picker v-model="wageDialog.pay_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="金额(元)" required><el-input-number v-model="wageDialog.amount" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="支付方式"><el-input v-model="wageDialog.method" placeholder="转账/现金/微信" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="wageDialog.note" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="wageDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveWage">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Refresh } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';
import { hasRole } from '../stores/auth';

const projects = ref<any[]>([]);
const projectId = ref<number | undefined>(undefined);
const loading = ref(false);
const saving = ref(false);
const teams = ref<any[]>([]);
const workers = ref<any[]>([]);
const wages = ref<any[]>([]);
const settlement = reactive<any>({ items: [], totals: {} });
const wageDialog = reactive<any>({ visible: false, pay_type: 'wage', team_id: null, worker_id: null, pay_date: new Date().toISOString().slice(0, 10), amount: 0, method: '转账', note: '' });

async function loadSettlement() {
  if (!projectId.value || !hasRole('boss', 'manager')) return;
  loading.value = true;
  try {
    const res = await api.get(`/projects/${projectId.value}/team-settlement`);
    settlement.items = res.data.items;
    settlement.totals = res.data.totals;
  } finally { loading.value = false; }
}
async function loadWages() {
  if (!projectId.value) return;
  const res = await api.get(`/projects/${projectId.value}/wage-payments`, { params: { pageSize: 100 } });
  wages.value = res.data.items;
}
async function loadAll() {
  if (!projectId.value) return;
  await Promise.all([loadSettlement(), loadWages()]);
}

function openWage() {
  Object.assign(wageDialog, { visible: true, pay_type: 'wage', team_id: null, worker_id: null, pay_date: new Date().toISOString().slice(0, 10), amount: 0, method: '转账', note: '' });
  workers.value = [];
}
async function onTeamChange(teamId: number) {
  wageDialog.worker_id = null;
  if (!teamId) { workers.value = []; return; }
  const res = await api.get('/workers', { params: { team_id: teamId, pageSize: 200 } });
  workers.value = res.data.items;
}
async function saveWage() {
  if (!wageDialog.team_id || !wageDialog.pay_date || !wageDialog.amount) return ElMessage.warning('请填写班组、日期和金额');
  saving.value = true;
  try {
    const res = await api.post(`/projects/${projectId.value}/wage-payments`, wageDialog);
    if (res.data.warning) ElMessage.warning(res.data.warning);
    else ElMessage.success('已保存');
    wageDialog.visible = false;
    await loadAll();
  } finally { saving.value = false; }
}
async function removeWage(row: any) {
  await ElMessageBox.confirm('确认删除该工资/借支记录？（软删除）', '删除确认', { type: 'warning' });
  await api.delete(`/projects/${projectId.value}/wage-payments/${row.id}`);
  ElMessage.success('已删除');
  await loadAll();
}

onMounted(async () => {
  const [p, t] = await Promise.all([
    api.get('/projects', { params: { pageSize: 200 } }),
    api.get('/teams', { params: { pageSize: 200 } }),
  ]);
  projects.value = p.data.items;
  teams.value = t.data.items;
  if (projects.value.length) {
    projectId.value = projects.value[0].id;
    await loadAll();
  }
});
</script>
