<template>
  <div class="page" v-loading="loading">
    <div class="page-header no-print">
      <div class="action-row">
        <el-button text :icon="ArrowLeft" @click="$router.push(`/projects/${claim.project_id}`)">返回项目</el-button>
        <h2 class="page-title">提报单详情</h2>
        <el-tag v-if="claim.status" :type="claimTag(claim.status)">{{ CLAIM_STATUS_LABELS[claim.status] }}</el-tag>
      </div>
      <div class="action-row">
        <el-button :icon="Printer" @click="printPage">打印</el-button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">提报单信息</div>
      <el-descriptions :column="3" border size="small" class="hide-mobile-print">
        <el-descriptions-item label="项目">{{ claim.project_id ? `项目 #${claim.project_id}` : '-' }}</el-descriptions-item>
        <el-descriptions-item label="期间/节点">{{ claim.period_label }}</el-descriptions-item>
        <el-descriptions-item label="类型">{{ claim.claim_type === 'monthly' ? '月度固定' : '节点提报' }}</el-descriptions-item>
        <el-descriptions-item label="提报日期">{{ String(claim.claim_date || '').slice(0, 10) }}</el-descriptions-item>
        <el-descriptions-item label="提报金额"><strong>{{ fmtMoney(claim.claimed_amount) }} 元</strong></el-descriptions-item>
        <el-descriptions-item label="核定金额"><strong style="color:#2563eb">{{ claim.approved_amount === null || claim.approved_amount === undefined ? '待核定' : `${fmtMoney(claim.approved_amount)} 元` }}</strong></el-descriptions-item>
        <el-descriptions-item label="罚款/扣款"><strong style="color:#dc2626">{{ fmtMoney(claim.deduction_total) }} 元</strong></el-descriptions-item>
        <el-descriptions-item label="净核定工程款"><strong style="color:#059669">{{ claim.net_approved_amount === null || claim.net_approved_amount === undefined ? '-' : `${fmtMoney(claim.net_approved_amount)} 元` }}</strong></el-descriptions-item>
        <el-descriptions-item label="核定日期">{{ claim.approved_date ? String(claim.approved_date).slice(0, 10) : '-' }}</el-descriptions-item>
        <el-descriptions-item label="创建时间" :span="2">{{ String(claim.created_at || '').slice(0, 16).replace('T', ' ') }}</el-descriptions-item>
      </el-descriptions>

      <div style="margin:16px 0">
        <el-steps :active="stepIndex" finish-status="success" align-center>
          <el-step title="提报" />
          <el-step title="甲方核定" />
          <el-step title="开票" />
          <el-step title="收款" />
        </el-steps>
      </div>

      <div v-if="claim.status === 'submitted' && hasRole('boss','manager')" class="approve-box no-print">
        <div class="card-title">录入甲方核定</div>
        <div class="form-grid">
          <el-form-item label="核定金额（元）" label-position="top">
            <el-input-number v-model="approveForm.approved_amount" :min="0" :precision="2" style="width:100%" />
          </el-form-item>
          <el-form-item label="核定日期" label-position="top">
            <el-date-picker v-model="approveForm.approved_date" type="date" value-format="YYYY-MM-DD" style="width:100%" />
          </el-form-item>
        </div>
        <el-button type="primary" :loading="saving" @click="approve">确认核定</el-button>
        <span class="muted" style="margin-left:10px">核定金额可小于提报金额</span>
      </div>

      <div class="card-title" style="margin-top:18px">提报明细</div>
      <div class="table-wrap">
        <el-table :data="claim.items || []" border size="small" show-summary :summary-method="summaryMethod">
          <el-table-column label="楼栋/楼层" min-width="120">
            <template #default="{ row }">{{ row.building_name }} / {{ row.floor_name }}</template>
          </el-table-column>
          <el-table-column prop="zone_name" label="区域" min-width="130" />
          <el-table-column prop="work_type" label="工种" width="110" />
          <el-table-column label="工程量(㎡)" width="115" align="right"><template #default="{ row }">{{ fmtMoney(row.quantity) }}</template></el-table-column>
          <el-table-column label="对甲方单价" width="115" align="right"><template #default="{ row }">{{ fmtMoney(row.unit_price) }}</template></el-table-column>
          <el-table-column label="金额(元)" width="130" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
        </el-table>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-title">附凭证 / 文档</div>
        <div class="action-row no-print" style="margin-bottom:10px">
          <el-select v-model="docForm.doc_type" style="width:120px">
            <el-option label="核定单" value="approval" />
            <el-option label="发票" value="invoice" />
            <el-option label="照片" value="photo" />
            <el-option label="合同" value="contract" />
            <el-option label="其他" value="other" />
          </el-select>
          <input type="file" @change="onDocFile" style="max-width:170px" />
          <el-button type="primary" size="small" :loading="docUploading" @click="uploadDoc">上传</el-button>
        </div>
        <el-table :data="docs" size="small" border empty-text="暂无凭证">
          <el-table-column label="类型" width="75"><template #default="{ row }"><el-tag size="small">{{ DOC_TYPE_LABELS[row.doc_type] || row.doc_type }}</el-tag></template></el-table-column>
          <el-table-column label="文件" min-width="150">
            <template #default="{ row }">
              <a :href="docUrl(row.id, true)" target="_blank" style="color:#2563eb">{{ row.file_name }}</a>
              <div class="muted">{{ (Number(row.file_size) / 1024).toFixed(1) }} KB · {{ row.uploaded_by_name || '' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <a :href="docUrl(row.id, false)" style="color:#2563eb;font-size:13px;margin-right:8px">下载</a>
              <el-button link type="danger" size="small" @click="removeDoc(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <div class="card">
        <div class="card-title">关联财务记录</div>
        <div class="muted" style="margin-bottom:6px">发票</div>
        <el-table :data="claim.invoices || []" size="small" border empty-text="暂无发票">
          <el-table-column prop="invoice_no" label="发票号" />
          <el-table-column label="金额" align="right"><template #default="{ row }">{{ fmtMoney(row.amount) }}</template></el-table-column>
          <el-table-column label="日期" width="100"><template #default="{ row }">{{ String(row.invoice_date).slice(0, 10) }}</template></el-table-column>
        </el-table>
        <div class="muted" style="margin:12px 0 6px">收款</div>
        <el-table :data="claim.payments || []" size="small" border empty-text="暂无收款">
          <el-table-column label="日期" width="100"><template #default="{ row }">{{ String(row.pay_date).slice(0, 10) }}</template></el-table-column>
          <el-table-column prop="method" label="方式" />
          <el-table-column label="金额" align="right"><template #default="{ row }">{{ fmtMoney(row.amount) }}</template></el-table-column>
        </el-table>
        <div class="muted" style="margin:12px 0 6px">罚款/扣款（合计 {{ fmtMoney(claim.deduction_total) }} 元）</div>
        <el-table :data="claim.deductions || []" size="small" border empty-text="暂无罚款/扣款">
          <el-table-column prop="team_name" label="班组" width="85" />
          <el-table-column label="责任人" width="85"><template #default="{ row }">{{ row.worker_name || row.person_name }}</template></el-table-column>
          <el-table-column label="金额" align="right" width="90"><template #default="{ row }"><span style="color:#dc2626">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
          <el-table-column prop="reason" label="原因" min-width="130" show-overflow-tooltip />
        </el-table>
        <div style="margin-top:10px" class="no-print">
          <el-button link type="primary" @click="$router.push({ path: `/projects/${claim.project_id}`, query: { tab: 'deductions' } })">管理项目罚款/扣款</el-button>
        </div>
        <div class="muted" style="margin-top:8px">开票、收款请在项目详情的「发票」「付款」页签录入。</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { ArrowLeft, Printer } from '@element-plus/icons-vue';
import api, { fmtMoney, CLAIM_STATUS_LABELS, DOC_TYPE_LABELS, docUrl } from '../api/http';
import { hasRole } from '../stores/auth';

const route = useRoute();
const id = Number(route.params.id);
const loading = ref(false);
const saving = ref(false);
const claim = ref<any>({});
const docs = ref<any[]>([]);
const docUploading = ref(false);
const docFile = ref<File | null>(null);
const docForm = reactive({ doc_type: 'approval' });
const approveForm = reactive({ approved_amount: 0, approved_date: new Date().toISOString().slice(0, 10) });

const stepIndex = computed(() => {
  const s = claim.value.status;
  if (s === 'submitted') return 1;
  if (s === 'approved') return 2;
  if (s === 'invoiced' || s === 'partial_paid') return 3;
  if (s === 'paid') return 4;
  return 0;
});

function claimTag(status: string) {
  return ({ submitted: 'warning', approved: 'primary', invoiced: 'info', partial_paid: 'warning', paid: 'success' } as any)[status] || 'info';
}

function summaryMethod({ columns, data }: any) {
  return columns.map((col: any, idx: number) => {
    if (idx === 0) return '合计';
    if (col.property === 'quantity') return fmtMoney(data.reduce((a: any, b: any) => a + Number(b.quantity || 0), 0));
    if (col.property === 'amount') return fmtMoney(data.reduce((a: any, b: any) => a + Number(b.amount || 0), 0));
    return '';
  });
}

async function load() {
  loading.value = true;
  try {
    const res = await api.get(`/claims/${id}`);
    claim.value = res.data;
    if (res.data.approved_amount !== null && res.data.approved_amount !== undefined) {
      approveForm.approved_amount = Number(res.data.approved_amount);
    } else {
      approveForm.approved_amount = Number(res.data.claimed_amount || 0);
    }
    await loadDocs();
  } finally {
    loading.value = false;
  }
}

async function loadDocs() {
  if (!claim.value.project_id) return;
  const res = await api.get(`/projects/${claim.value.project_id}/documents`, { params: { claim_id: id, pageSize: 100 } });
  docs.value = res.data.items;
}

async function approve() {
  if (approveForm.approved_amount === null || approveForm.approved_amount === undefined) return ElMessage.warning('请输入核定金额');
  await ElMessageBox.confirm(`确认核定金额为 ${fmtMoney(approveForm.approved_amount)} 元？`, '核定确认', { type: 'warning' });
  saving.value = true;
  try {
    await api.post(`/claims/${id}/approve`, approveForm);
    ElMessage.success('核定已录入');
    await load();
  } finally {
    saving.value = false;
  }
}

function onDocFile(e: Event) {
  docFile.value = (e.target as HTMLInputElement).files?.[0] || null;
}

async function uploadDoc() {
  if (!docFile.value) return ElMessage.warning('请选择文件');
  docUploading.value = true;
  try {
    const fd = new FormData();
    fd.append('project_id', String(claim.value.project_id));
    fd.append('claim_id', String(id));
    fd.append('doc_type', docForm.doc_type);
    fd.append('file', docFile.value);
    await api.post('/documents', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    ElMessage.success('凭证已上传');
    docFile.value = null;
    await loadDocs();
  } finally {
    docUploading.value = false;
  }
}

async function removeDoc(row: any) {
  await ElMessageBox.confirm(`确认删除凭证「${row.file_name}」？`, '删除确认', { type: 'warning' });
  await api.delete(`/documents/${row.id}`);
  ElMessage.success('已删除');
  await loadDocs();
}

function printPage() {
  window.print();
}

onMounted(load);
</script>

<style scoped>
.approve-box { background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 10px; padding: 14px; margin: 12px 0; }
</style>
