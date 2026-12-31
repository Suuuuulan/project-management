<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">工作台</h2>
        <div class="muted">项目全景数字与预警</div>
      </div>
      <div class="action-row">
        <el-select v-model="companyId" placeholder="全部公司" clearable style="width: 200px" @change="load">
          <el-option v-for="c in companies" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
        <el-button :icon="Refresh" @click="load">刷新</el-button>
        <el-button v-if="hasRole('boss','manager')" type="primary" :icon="Plus" @click="$router.push('/projects/new')">新建项目</el-button>
      </div>
    </div>

    <div class="stat-grid" v-loading="loading">
      <div class="stat-card"><div class="label">项目数</div><div class="value">{{ data.totals.project_count || 0 }}</div></div>
      <div class="stat-card"><div class="label">合同预估总额（元）</div><div class="value">{{ fmtMoney(data.totals.contract_amount) }}</div></div>
      <div class="stat-card"><div class="label">累计产值（元）</div><div class="value">{{ fmtMoney(data.totals.output_value) }}</div></div>
      <div class="stat-card"><div class="label">累计提报 / 核定（元）</div><div class="value">{{ fmtMoney(data.totals.claimed_total) }}</div><div class="sub">核定 {{ fmtMoney(data.totals.approved_total) }}</div></div>
      <div class="stat-card"><div class="label">累计开票 / 收款（元）</div><div class="value">{{ fmtMoney(data.totals.invoiced_total) }}</div><div class="sub">已收 {{ fmtMoney(data.totals.paid_total) }}</div></div>
      <div class="stat-card"><div class="label">应收（元）</div><div class="value" style="color:#dc2626">{{ fmtMoney(data.totals.receivable) }}</div><div class="sub">应付进度款 {{ fmtMoney(data.totals.payable) }} · 欠付 {{ fmtMoney(data.totals.outstanding) }}</div></div>
      <div class="stat-card"><div class="label">质保金（元）</div><div class="value">{{ fmtMoney(data.totals.warranty_amount) }}</div></div>
    </div>

    <div class="card section-gap" v-if="data.warnings.length">
      <div class="card-title"><span>⚠️ 预警（{{ data.warnings.length }}）</span></div>
      <div class="warning-list">
        <el-alert v-for="(w, idx) in data.warnings" :key="idx" :title="`${w.project_name}：${w.message}`"
          :type="w.type === 'outstanding' ? 'error' : w.type === 'warranty' ? 'warning' : 'info'"
          show-icon :closable="false" style="margin-bottom:8px;cursor:pointer" @click="$router.push(`/projects/${w.project_id}`)" />
      </div>
    </div>

    <div class="card section-gap">
      <div class="card-title"><span>项目一览</span><span class="muted">共 {{ data.projects.length }} 个项目</span></div>
      <div class="table-wrap">
        <el-table :data="data.projects" v-loading="loading" stripe @row-click="(row) => $router.push(`/projects/${row.id}`)" class="clickable-row" style="min-width: 1150px">
          <el-table-column prop="name" label="项目" min-width="190" fixed>
            <template #default="{ row }">
              <div style="font-weight:600">{{ row.name }}</div>
              <div class="muted">{{ row.company_name }} · {{ row.manager_name || '未指定' }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="status" label="状态" width="90">
            <template #default="{ row }"><el-tag size="small" :type="row.status === 'active' ? 'success' : 'info'">{{ STATUS_LABELS[row.status] || row.status }}</el-tag></template>
          </el-table-column>
          <el-table-column label="合同额" min-width="120" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.metrics.contract_amount) }}</span></template></el-table-column>
          <el-table-column label="累计产值" min-width="120" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.metrics.output_value) }}</span></template></el-table-column>
          <el-table-column label="提报" min-width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.claimed_total) }}</template></el-table-column>
          <el-table-column label="核定" min-width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.approved_total) }}</template></el-table-column>
          <el-table-column label="开票" min-width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.invoiced_total) }}</template></el-table-column>
          <el-table-column label="收款" min-width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.paid_total) }}</template></el-table-column>
          <el-table-column label="应收" min-width="110" align="right"><template #default="{ row }"><span style="color:#dc2626;font-weight:600">{{ fmtMoney(row.metrics.receivable) }}</span></template></el-table-column>
          <el-table-column label="进度" width="150">
            <template #default="{ row }">
              <el-progress :percentage="Number(row.metrics.progress_pct)" :stroke-width="8" :format="(p) => `${p}%`" />
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Plus, Refresh } from '@element-plus/icons-vue';
import api, { fmtMoney, STATUS_LABELS } from '../api/http';
import { hasRole } from '../stores/auth';

const loading = ref(false);
const companyId = ref<number | undefined>(undefined);
const companies = ref<any[]>([]);
const data = reactive<any>({
  totals: {},
  warnings: [],
  projects: [],
});

async function load() {
  loading.value = true;
  try {
    const res = await api.get('/dashboard', { params: { company_id: companyId.value || undefined } });
    Object.assign(data, res.data);
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  const c = await api.get('/companies');
  companies.value = c.data.items;
  await load();
});
</script>
