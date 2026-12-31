<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">项目列表</h2>
        <div class="muted">签约公司 · 合同 · 产值 · 收款全景</div>
      </div>
      <div class="action-row">
        <el-input v-model="filters.keyword" placeholder="搜索项目/甲方/地点" clearable style="width: 210px" @keyup.enter="load" />
        <el-select v-model="filters.company_id" placeholder="全部公司" clearable style="width: 180px" @change="load">
          <el-option v-for="c in companies" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
        <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 130px" @change="load">
          <el-option v-for="(label, key) in STATUS_LABELS" :key="key" :label="label" :value="key" />
        </el-select>
        <el-button :icon="Search" @click="load">查询</el-button>
        <el-button v-if="hasRole('boss','manager')" type="primary" :icon="Plus" @click="$router.push('/projects/new')">新建项目</el-button>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <el-table :data="items" v-loading="loading" stripe style="min-width: 1200px">
          <el-table-column label="项目" min-width="210" fixed>
            <template #default="{ row }">
              <div style="font-weight:600;cursor:pointer;color:#2563eb" @click="$router.push(`/projects/${row.id}`)">{{ row.name }}</div>
              <div class="muted">{{ row.company_name }} · {{ row.manager_name || '未指定负责人' }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="client_name" label="甲方" min-width="130" />
          <el-table-column prop="location" label="地点" min-width="110" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }"><el-tag size="small" :type="row.status === 'active' ? 'success' : 'info'">{{ STATUS_LABELS[row.status] }}</el-tag></template>
          </el-table-column>
          <el-table-column label="合同额" min-width="120" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.contract_amount) }}</template></el-table-column>
          <el-table-column label="累计产值" min-width="120" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.output_value) }}</template></el-table-column>
          <el-table-column label="核定" min-width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.approved_total) }}</template></el-table-column>
          <el-table-column label="应收" min-width="110" align="right"><template #default="{ row }">{{ fmtMoney(row.metrics.receivable) }}</template></el-table-column>
          <el-table-column label="进度" width="130"><template #default="{ row }"><el-progress :percentage="Number(row.metrics.progress_pct)" :stroke-width="8" /></template></el-table-column>
          <el-table-column label="操作" width="180" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="$router.push(`/projects/${row.id}`)">详情</el-button>
              <el-button v-if="hasRole('boss','manager','pm')" link type="primary" @click="$router.push(`/projects/${row.id}/edit`)">编辑</el-button>
              <el-button v-if="hasRole('boss','manager')" link type="danger" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:12px">
        <el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="total" layout="total, prev, pager, next" @current-change="load" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Search } from '@element-plus/icons-vue';
import api, { fmtMoney, STATUS_LABELS } from '../api/http';
import { hasRole } from '../stores/auth';

const loading = ref(false);
const items = ref<any[]>([]);
const companies = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const filters = reactive<any>({ keyword: '', company_id: undefined, status: undefined });

async function load() {
  loading.value = true;
  try {
    const res = await api.get('/projects', { params: { page: page.value, pageSize: pageSize.value, ...filters, company_id: filters.company_id || undefined, status: filters.status || undefined } });
    items.value = res.data.items;
    total.value = res.data.total;
  } finally {
    loading.value = false;
  }
}

async function remove(row: any) {
  await ElMessageBox.confirm(`确认删除项目「${row.name}」？（软删除）`, '删除确认', { type: 'warning' });
  await api.delete(`/projects/${row.id}`);
  ElMessage.success('已删除');
  load();
}

onMounted(async () => {
  const c = await api.get('/companies');
  companies.value = c.data.items;
  await load();
});
</script>
