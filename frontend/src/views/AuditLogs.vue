<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">操作日志</h2>
        <div class="muted">记录操作人、时间、实体、动作、修改前后 JSON 与 IP</div>
      </div>
    </div>

    <div class="card">
      <div class="action-row" style="margin-bottom:12px">
        <el-select v-model="filters.user_id" clearable placeholder="操作人" style="width:140px" @change="search">
          <el-option v-for="u in users" :key="u.id" :label="`${u.real_name}（${u.username}）`" :value="u.id" />
        </el-select>
        <el-select v-model="filters.project_id" clearable filterable placeholder="项目" style="width:190px" @change="search">
          <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
        </el-select>
        <el-input v-model="filters.action" placeholder="动作关键词，如 change_zone_quantity" clearable style="width:220px" @keyup.enter="search" />
        <el-date-picker v-model="filters.from" type="date" value-format="YYYY-MM-DD" placeholder="开始日期" style="width:140px" />
        <el-date-picker v-model="filters.to" type="date" value-format="YYYY-MM-DD" placeholder="结束日期" style="width:140px" />
        <el-button type="primary" :icon="Search" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </div>

      <div class="table-wrap">
        <el-table :data="items" v-loading="loading" stripe style="min-width: 900px">
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="two-col" style="padding:8px">
                <div><div class="muted">修改前 before_json</div><pre class="json-box">{{ pretty(row.before_json) }}</pre></div>
                <div><div class="muted">修改后 after_json</div><pre class="json-box">{{ pretty(row.after_json) }}</pre></div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="时间" width="155"><template #default="{ row }">{{ String(row.created_at).slice(0, 19).replace('T', ' ') }}</template></el-table-column>
          <el-table-column label="操作人" width="110"><template #default="{ row }">{{ row.user_name || row.username || '-' }}</template></el-table-column>
          <el-table-column prop="action" label="动作" width="150" />
          <el-table-column prop="entity_type" label="实体" width="120" />
          <el-table-column prop="entity_id" label="实体ID" width="80" />
          <el-table-column prop="project_name" label="项目" min-width="150"><template #default="{ row }">{{ row.project_name || '-' }}</template></el-table-column>
          <el-table-column prop="ip" label="IP" width="130" />
        </el-table>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:12px">
        <el-pagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="total, prev, pager, next" @current-change="load" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Search } from '@element-plus/icons-vue';
import api from '../api/http';

const loading = ref(false);
const items = ref<any[]>([]);
const users = ref<any[]>([]);
const projects = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(30);
const filters = reactive<any>({ user_id: undefined, project_id: undefined, action: '', from: '', to: '' });

function pretty(v: any) {
  if (v === null || v === undefined) return '-';
  try { return JSON.stringify(typeof v === 'string' ? JSON.parse(v) : v, null, 2); } catch { return String(v); }
}

async function load() {
  loading.value = true;
  try {
    const res = await api.get('/audit-logs', {
      params: {
        page: page.value, pageSize: pageSize.value,
        user_id: filters.user_id || undefined, project_id: filters.project_id || undefined,
        action: filters.action || undefined, from: filters.from || undefined, to: filters.to || undefined,
      },
    });
    items.value = res.data.items;
    total.value = res.data.total;
  } finally { loading.value = false; }
}
function search() { page.value = 1; load(); }
function reset() {
  Object.assign(filters, { user_id: undefined, project_id: undefined, action: '', from: '', to: '' });
  search();
}

onMounted(async () => {
  const [u, p] = await Promise.all([
    api.get('/users/options').catch(() => ({ data: { items: [] } })),
    api.get('/projects', { params: { pageSize: 200 } }).catch(() => ({ data: { items: [] } })),
  ]);
  users.value = u.data.items;
  projects.value = p.data.items;
  await load();
});
</script>

<style scoped>
.json-box { background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px; max-height: 300px; overflow: auto; font-size: 12px; white-space: pre-wrap; word-break: break-all; margin: 4px 0 0; }
</style>
