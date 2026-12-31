<template>
  <div v-loading="loading">
    <!-- 日工考勤 -->
    <div class="card">
      <div class="card-title">
        <span>日工考勤（绑定区域，同步区域进度）</span>
        <el-button v-if="canWriteBusiness()" type="primary" size="small" :icon="Plus" @click="openAttendance">录入日工出勤</el-button>
      </div>
      <div class="muted" style="margin-bottom:10px">日工工资 = 工人日薪 × 出勤天数；该区域完成量照常计入进度与对甲方产值，不重复计入班组包干。</div>
      <div class="table-wrap">
        <el-table :data="attendanceItems" size="small" stripe style="min-width: 780px">
          <el-table-column label="日期" width="100"><template #default="{ row }">{{ String(row.work_date).slice(0, 10) }}</template></el-table-column>
          <el-table-column prop="worker_name" label="工人" width="90" />
          <el-table-column prop="team_name" label="班组" width="90" />
          <el-table-column prop="zone_name" label="区域" min-width="120"><template #default="{ row }">{{ row.zone_name || '-' }}</template></el-table-column>
          <el-table-column label="天数" width="75" align="right"><template #default="{ row }">{{ row.days }}</template></el-table-column>
          <el-table-column label="日薪" width="95" align="right"><template #default="{ row }">{{ fmtMoney(row.daily_wage) }}</template></el-table-column>
          <el-table-column label="金额" width="105" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
          <el-table-column prop="note" label="备注" min-width="110" show-overflow-tooltip />
        </el-table>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
        <span class="muted">合计出勤 {{ attTotalDays }} 天，金额 {{ fmtMoney(attTotalAmount) }} 元</span>
        <el-pagination v-model:current-page="attPage" :page-size="10" :total="attTotal" layout="prev, pager, next" small @current-change="loadAttendance" />
      </div>
    </div>

    <!-- 班组包干单价：仅老板/管理人员 -->
    <div class="card" v-if="hasRole('boss','manager')">
      <div class="card-title">
        <span>班组包干单价（元/㎡）</span>
        <el-button type="primary" size="small" :icon="Plus" @click="openRate">设置班组单价</el-button>
      </div>
      <div class="table-wrap">
        <el-table :data="rates" size="small" border empty-text="尚未设置班组包干单价">
          <el-table-column prop="team_name" label="班组" />
          <el-table-column prop="work_type" label="工种" />
          <el-table-column label="包干单价（元/㎡）" align="right"><template #default="{ row }">{{ fmtMoney(row.unit_price) }}</template></el-table-column>
        </el-table>
      </div>
    </div>

    <!-- 班组结算：仅老板/管理人员（pm 不可见班组单价） -->
    <div class="card" v-if="hasRole('boss','manager')">
      <div class="card-title"><span>班组结算单</span><el-button size="small" :icon="Refresh" @click="loadSettlement">刷新</el-button></div>
      <div class="stat-grid" style="margin-bottom:12px">
        <div class="stat-card"><div class="label">应得合计（包干+日工）</div><div class="value">{{ fmtMoney(settlement.totals?.total_due) }}</div><div class="sub">包干 {{ fmtMoney(settlement.totals?.package_amount) }} · 日工 {{ fmtMoney(settlement.totals?.day_amount) }}</div></div>
        <div class="stat-card"><div class="label">已发工资</div><div class="value">{{ fmtMoney(settlement.totals?.wage_paid) }}</div></div>
        <div class="stat-card"><div class="label">借支</div><div class="value">{{ fmtMoney(settlement.totals?.advance) }}</div></div>
        <div class="stat-card"><div class="label">未发余额</div><div class="value" style="color:#dc2626">{{ fmtMoney(settlement.totals?.unpaid_balance) }}</div></div>
      </div>
      <div class="table-wrap">
        <el-table :data="settlement.items" size="small" stripe style="min-width: 1000px" :row-class-name="settlementRowClass">
          <el-table-column prop="team_name" label="班组" width="95" fixed />
          <el-table-column label="包干工程量(㎡)" width="115" align="right"><template #default="{ row }">{{ fmtMoney(row.package_quantity) }}</template></el-table-column>
          <el-table-column label="包干金额" width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.package_amount) }}</template></el-table-column>
          <el-table-column label="日工天数" width="85" align="right"><template #default="{ row }">{{ row.day_days }}</template></el-table-column>
          <el-table-column label="日工金额" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.day_amount) }}</template></el-table-column>
          <el-table-column label="应得合计" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.total_due) }}</span></template></el-table-column>
          <el-table-column label="已发" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.wage_paid) }}</template></el-table-column>
          <el-table-column label="借支" width="95" align="right"><template #default="{ row }">{{ fmtMoney(row.advance) }}</template></el-table-column>
          <el-table-column label="未发余额" width="110" align="right"><template #default="{ row }"><span class="money" :style="{ color: Number(row.unpaid_balance) < 0 ? '#dc2626' : '#111827' }">{{ fmtMoney(row.unpaid_balance) }}</span></template></el-table-column>
          <el-table-column label="明细/提醒" min-width="200">
            <template #default="{ row }">
              <div v-for="(d, i) in row.package_details" :key="i" class="muted">{{ d.work_type }} {{ fmtMoney(d.quantity) }}㎡ × {{ d.unit_price ?? '未设单价' }} = {{ fmtMoney(d.amount) }}</div>
              <el-tag v-for="(w, i) in row.warnings" :key="i" type="danger" size="small" style="margin-top:4px;white-space:normal;height:auto">{{ w }}</el-tag>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <!-- 工资发放/借支 -->
    <div class="card">
      <div class="card-title">
        <span>工资发放 / 借支记录</span>
        <el-button v-if="canWriteBusiness()" type="primary" size="small" :icon="Plus" @click="openWage">录入发放/借支</el-button>
      </div>
      <div class="table-wrap">
        <el-table :data="wageItems" size="small" stripe style="min-width: 780px">
          <el-table-column label="日期" width="100"><template #default="{ row }">{{ String(row.pay_date).slice(0, 10) }}</template></el-table-column>
          <el-table-column prop="team_name" label="班组" width="95" />
          <el-table-column prop="worker_name" label="工人" width="90"><template #default="{ row }">{{ row.worker_name || '-' }}</template></el-table-column>
          <el-table-column label="类型" width="80"><template #default="{ row }"><el-tag size="small" :type="row.pay_type === 'wage' ? 'success' : 'warning'">{{ row.pay_type === 'wage' ? '工资' : '借支' }}</el-tag></template></el-table-column>
          <el-table-column label="金额" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
          <el-table-column prop="method" label="方式" width="90" />
          <el-table-column prop="handler_name" label="经手人" width="90" />
          <el-table-column prop="note" label="备注" min-width="120" show-overflow-tooltip />
          <el-table-column label="操作" width="80" v-if="hasRole('boss','manager')">
            <template #default="{ row }"><el-button link type="danger" size="small" @click="removeWage(row)">删除</el-button></template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <!-- 日工考勤录入 -->
    <el-dialog v-model="attDialog.visible" title="录入日工出勤" width="560px" append-to-body>
      <el-form label-width="100px">
        <el-form-item label="出勤日期" required><el-date-picker v-model="attDialog.work_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="绑定区域" required>
          <el-select v-model="attDialog.zone_id" filterable placeholder="选择区域" style="width:100%">
            <el-option v-for="z in zones" :key="z.id" :label="`${z.building_name} / ${z.floor_name} / ${z.name}（${z.work_type}，余 ${fmtMoney(Number(z.total_quantity)-Number(z.completed_quantity))}㎡）`" :value="z.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="出勤工人" required>
          <el-select v-model="attDialog.worker_ids" multiple filterable placeholder="可多选工人" style="width:100%">
            <el-option v-for="w in workers" :key="w.id" :label="`${w.name}（${w.team_name || '无班组'}，日薪 ${fmtMoney(w.daily_wage)}）`" :value="w.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="每人出勤天数" required><el-input-number v-model="attDialog.days" :min="0.5" :max="31" :step="0.5" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="同步完成面积">
          <el-input-number v-model="attDialog.completed_quantity" :min="0" :precision="2" style="width:100%" placeholder="该区域本次完成面积(㎡)" />
          <div class="muted">填写后自动生成区域进度记录（日工模式不重复计算包干费用）；不填则只记考勤。</div>
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="attDialog.note" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="attDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveAttendance">保存</el-button></template>
    </el-dialog>

    <!-- 班组单价 -->
    <el-dialog v-model="rateDialog.visible" title="设置班组包干单价" width="440px" append-to-body>
      <el-form label-width="100px">
        <el-form-item label="班组" required>
          <el-select v-model="rateDialog.team_id" style="width:100%">
            <el-option v-for="t in teams" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="工种" required>
          <el-select v-model="rateDialog.work_type" filterable allow-create style="width:100%">
            <el-option v-for="w in workTypes" :key="w" :label="w" :value="w" />
          </el-select>
        </el-form-item>
        <el-form-item label="班组单价" required><el-input-number v-model="rateDialog.unit_price" :min="0" :precision="2" style="width:100%" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="rateDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveRate">保存</el-button></template>
    </el-dialog>

    <!-- 工资/借支 -->
    <el-dialog v-model="wageDialog.visible" title="录入工资发放 / 借支" width="480px" append-to-body>
      <el-form label-width="95px">
        <el-form-item label="类型" required>
          <el-radio-group v-model="wageDialog.pay_type">
            <el-radio-button value="wage">工资发放</el-radio-button>
            <el-radio-button value="advance">借支</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="班组" required>
          <el-select v-model="wageDialog.team_id" style="width:100%" @change="onWageTeamChange">
            <el-option v-for="t in teams" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="工人（选填）">
          <el-select v-model="wageDialog.worker_id" clearable filterable style="width:100%" placeholder="不选则记到班组">
            <el-option v-for="w in wageWorkers" :key="w.id" :label="w.name" :value="w.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="日期" required><el-date-picker v-model="wageDialog.pay_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="金额(元)" required><el-input-number v-model="wageDialog.amount" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="支付方式"><el-input v-model="wageDialog.method" placeholder="现金/转账/微信" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="wageDialog.note" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="wageDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveWage">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Refresh } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';
import { canWriteBusiness, hasRole } from '../stores/auth';

const props = defineProps<{ projectId: number | string; contractItems?: any[] }>();

const loading = ref(false);
const saving = ref(false);
const teams = ref<any[]>([]);
const workers = ref<any[]>([]);
const zones = ref<any[]>([]);
const workTypes = computed(() => {
  const list = (props.contractItems || []).map((i: any) => i.work_type).filter(Boolean);
  return list.length ? list : ['混凝土地面', '内墙抹灰'];
});

const attendanceItems = ref<any[]>([]);
const attTotal = ref(0);
const attPage = ref(1);
const attTotalDays = ref('0.00');
const attTotalAmount = ref('0.00');

const rates = ref<any[]>([]);
const settlement = reactive<any>({ items: [], totals: {} });
const wageItems = ref<any[]>([]);
const wageWorkers = ref<any[]>([]);

const attDialog = reactive<any>({ visible: false, work_date: new Date().toISOString().slice(0, 10), zone_id: null, worker_ids: [], days: 1, completed_quantity: 0, note: '' });
const rateDialog = reactive<any>({ visible: false, team_id: null, work_type: '混凝土地面', unit_price: 0 });
const wageDialog = reactive<any>({ visible: false, pay_type: 'wage', team_id: null, worker_id: null, pay_date: new Date().toISOString().slice(0, 10), amount: 0, method: '转账', note: '' });

function settlementRowClass({ row }: any) {
  return row.warnings && row.warnings.length ? 'warning-row' : '';
}

async function loadAttendance() {
  const res = await api.get(`/projects/${props.projectId}/attendance`, { params: { page: attPage.value, pageSize: 10 } });
  attendanceItems.value = res.data.items;
  attTotal.value = res.data.total;
  attTotalDays.value = res.data.total_days;
  attTotalAmount.value = res.data.total_amount;
}
async function loadRates() {
  if (!hasRole('boss', 'manager')) return;
  const res = await api.get(`/projects/${props.projectId}/team-rates`);
  rates.value = res.data.items;
}
async function loadSettlement() {
  if (!hasRole('boss', 'manager')) return;
  const res = await api.get(`/projects/${props.projectId}/team-settlement`);
  settlement.items = res.data.items;
  settlement.totals = res.data.totals;
}
async function loadWages() {
  const res = await api.get(`/projects/${props.projectId}/wage-payments`, { params: { pageSize: 50 } });
  wageItems.value = res.data.items;
}
async function loadAll() {
  loading.value = true;
  try {
    await Promise.all([loadAttendance(), loadRates(), loadSettlement(), loadWages()]);
  } finally {
    loading.value = false;
  }
}

function openAttendance() {
  attDialog.work_date = new Date().toISOString().slice(0, 10);
  attDialog.zone_id = null;
  attDialog.worker_ids = [];
  attDialog.days = 1;
  attDialog.completed_quantity = 0;
  attDialog.note = '';
  attDialog.visible = true;
}
async function saveAttendance() {
  if (!attDialog.work_date || !attDialog.zone_id) return ElMessage.warning('请选择日期和区域');
  if (!attDialog.worker_ids.length) return ElMessage.warning('请至少选择一名工人');
  saving.value = true;
  try {
    const res = await api.post('/attendance', {
      project_id: props.projectId, zone_id: attDialog.zone_id, work_date: attDialog.work_date,
      days: attDialog.days, note: attDialog.note,
      completed_quantity: attDialog.completed_quantity > 0 ? attDialog.completed_quantity : undefined,
      workers: attDialog.worker_ids.map((id: number) => ({ worker_id: id, days: attDialog.days })),
    });
    ElMessage.success(res.data.message || '已录入');
    attDialog.visible = false;
    await Promise.all([loadAttendance(), loadSettlement(), loadWages()]);
  } finally {
    saving.value = false;
  }
}

function openRate() {
  rateDialog.team_id = null;
  rateDialog.work_type = workTypes.value[0] || '混凝土地面';
  rateDialog.unit_price = 0;
  rateDialog.visible = true;
}
async function saveRate() {
  if (!rateDialog.team_id || !rateDialog.work_type) return ElMessage.warning('请选择班组和工种');
  saving.value = true;
  try {
    await api.post(`/projects/${props.projectId}/team-rates`, rateDialog);
    ElMessage.success('班组单价已保存');
    rateDialog.visible = false;
    await Promise.all([loadRates(), loadSettlement()]);
  } finally {
    saving.value = false;
  }
}

function openWage() {
  wageDialog.pay_type = 'wage';
  wageDialog.team_id = null;
  wageDialog.worker_id = null;
  wageDialog.pay_date = new Date().toISOString().slice(0, 10);
  wageDialog.amount = 0;
  wageDialog.method = '转账';
  wageDialog.note = '';
  wageWorkers.value = [];
  wageDialog.visible = true;
}
async function onWageTeamChange(teamId: number) {
  wageDialog.worker_id = null;
  if (!teamId) { wageWorkers.value = []; return; }
  const res = await api.get('/workers', { params: { team_id: teamId, pageSize: 200 } });
  wageWorkers.value = res.data.items;
}
async function saveWage() {
  if (!wageDialog.team_id || !wageDialog.pay_date || !wageDialog.amount) return ElMessage.warning('请填写班组、日期和金额');
  saving.value = true;
  try {
    const res = await api.post(`/projects/${props.projectId}/wage-payments`, wageDialog);
    if (res.data.warning) ElMessage.warning(res.data.warning);
    else ElMessage.success('已保存');
    wageDialog.visible = false;
    await Promise.all([loadWages(), loadSettlement()]);
  } finally {
    saving.value = false;
  }
}
async function removeWage(row: any) {
  await ElMessageBox.confirm('确认删除该工资/借支记录？（软删除）', '删除确认', { type: 'warning' });
  await api.delete(`/projects/${props.projectId}/wage-payments/${row.id}`);
  ElMessage.success('已删除');
  await Promise.all([loadWages(), loadSettlement()]);
}

async function loadBase() {
  if (!props.projectId) return;
  const [t, w, s] = await Promise.all([
    api.get('/teams', { params: { pageSize: 200 } }),
    api.get('/workers', { params: { pageSize: 200 } }).catch(() => ({ data: { items: [] } })),
    api.get(`/projects/${props.projectId}/structure`),
  ]);
  teams.value = t.data.items;
  workers.value = w.data.items;
  zones.value = s.data.zones.map((z: any) => ({ ...z }));
  const buildings = s.data.buildings || [];
  const labelMap = new Map<number, { building_name: string; floor_name: string }>();
  for (const b of buildings) for (const f of b.floors) for (const z of f.zones) labelMap.set(z.id, { building_name: b.name, floor_name: f.name });
  zones.value = zones.value.map((z: any) => ({ ...z, ...(labelMap.get(z.id) || { building_name: '', floor_name: '' }) }));
}

watch(() => props.projectId, async () => { await loadBase(); await loadAll(); });
onMounted(async () => { await loadBase(); await loadAll(); });
</script>

<style scoped>
:deep(.warning-row) { background: #fff1f2 !important; }
</style>
