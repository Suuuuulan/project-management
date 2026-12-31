<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">班组与工人</h2>
        <div class="muted">班组包干、工人日薪与考勤档案</div>
      </div>
    </div>

    <div class="card">
      <el-tabs v-model="tab">
        <el-tab-pane label="班组" name="teams">
          <div class="action-row" style="margin-bottom:12px">
            <el-input v-model="teamKeyword" placeholder="搜索班组/组长" clearable style="width:200px" @keyup.enter="loadTeams" />
            <el-button :icon="Search" @click="loadTeams">查询</el-button>
            <div style="flex:1"></div>
            <el-button v-if="hasRole('boss','manager')" type="primary" :icon="Plus" @click="openTeam()">新增班组</el-button>
          </div>
          <div class="table-wrap">
            <el-table :data="teams" v-loading="loading" stripe style="min-width: 600px">
              <el-table-column prop="name" label="班组名称" min-width="130" />
              <el-table-column prop="leader_name" label="组长" width="110" />
              <el-table-column prop="phone" label="电话" width="140" />
              <el-table-column prop="worker_count" label="工人数" width="90" />
              <el-table-column label="操作" width="160" v-if="hasRole('boss','manager')">
                <template #default="{ row }">
                  <el-button link type="primary" @click="openTeam(row)">编辑</el-button>
                  <el-button link type="danger" @click="removeTeam(row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="工人" name="workers">
          <div class="action-row" style="margin-bottom:12px">
            <el-input v-model="workerKeyword" placeholder="搜索姓名/身份证" clearable style="width:200px" @keyup.enter="loadWorkers" />
            <el-select v-model="teamFilter" clearable placeholder="全部班组" style="width:150px" @change="loadWorkers">
              <el-option v-for="t in allTeams" :key="t.id" :label="t.name" :value="t.id" />
            </el-select>
            <el-button :icon="Search" @click="loadWorkers">查询</el-button>
            <div style="flex:1"></div>
            <el-button v-if="hasRole('boss','manager')" type="primary" :icon="Plus" @click="openWorker()">新增工人</el-button>
          </div>
          <div class="table-wrap">
            <el-table :data="workers" v-loading="loading" stripe style="min-width: 800px">
              <el-table-column prop="name" label="姓名" width="100" />
              <el-table-column prop="team_name" label="班组" width="110" />
              <el-table-column prop="work_type" label="工种" width="110" />
              <el-table-column prop="id_card" label="身份证号" min-width="180" />
              <el-table-column label="日薪(元)" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.daily_wage) }}</template></el-table-column>
              <el-table-column prop="entry_date" label="进场日期" width="115"><template #default="{ row }">{{ row.entry_date ? String(row.entry_date).slice(0, 10) : '-' }}</template></el-table-column>
              <el-table-column label="操作" width="190">
                <template #default="{ row }">
                  <el-button link type="primary" @click="$router.push(`/workers/${row.id}`)">详情</el-button>
                  <template v-if="hasRole('boss','manager')">
                    <el-button link type="primary" @click="openWorker(row)">编辑</el-button>
                    <el-button link type="danger" @click="removeWorker(row)">删除</el-button>
                  </template>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <el-dialog v-model="teamDialog.visible" :title="teamDialog.id ? '编辑班组' : '新增班组'" width="430px" append-to-body>
      <el-form label-width="85px">
        <el-form-item label="班组名称" required><el-input v-model="teamDialog.name" /></el-form-item>
        <el-form-item label="组长"><el-input v-model="teamDialog.leader_name" /></el-form-item>
        <el-form-item label="电话"><el-input v-model="teamDialog.phone" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="teamDialog.visible = false">取消</el-button><el-button type="primary" @click="saveTeam">保存</el-button></template>
    </el-dialog>

    <el-dialog v-model="workerDialog.visible" :title="workerDialog.id ? '编辑工人' : '新增工人'" width="480px" append-to-body>
      <el-form label-width="95px">
        <el-form-item label="姓名" required><el-input v-model="workerDialog.name" /></el-form-item>
        <el-form-item label="所属班组">
          <el-select v-model="workerDialog.team_id" clearable style="width:100%">
            <el-option v-for="t in allTeams" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="身份证号"><el-input v-model="workerDialog.id_card" maxlength="18" /></el-form-item>
        <el-form-item label="工种">
          <el-select v-model="workerDialog.work_type" filterable allow-create clearable style="width:100%">
            <el-option label="混凝土地面" value="混凝土地面" />
            <el-option label="内墙抹灰" value="内墙抹灰" />
          </el-select>
        </el-form-item>
        <el-form-item label="日薪(元)"><el-input-number v-model="workerDialog.daily_wage" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="进场日期"><el-date-picker v-model="workerDialog.entry_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        <el-form-item label="离场日期"><el-date-picker v-model="workerDialog.leave_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="workerDialog.visible = false">取消</el-button><el-button type="primary" @click="saveWorker">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Search } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';
import { hasRole } from '../stores/auth';

const tab = ref('teams');
const loading = ref(false);
const teams = ref<any[]>([]);
const allTeams = ref<any[]>([]);
const workers = ref<any[]>([]);
const teamKeyword = ref('');
const workerKeyword = ref('');
const teamFilter = ref<number | undefined>(undefined);

const teamDialog = reactive<any>({ visible: false, id: null, name: '', leader_name: '', phone: '' });
const workerDialog = reactive<any>({ visible: false, id: null, name: '', team_id: null, id_card: '', work_type: '', daily_wage: 0, entry_date: '', leave_date: '' });

async function loadTeams() {
  loading.value = true;
  try {
    const res = await api.get('/teams', { params: { pageSize: 200, keyword: teamKeyword.value || undefined } });
    teams.value = res.data.items;
    if (!teamKeyword.value) allTeams.value = res.data.items;
  } finally { loading.value = false; }
}
async function loadWorkers() {
  loading.value = true;
  try {
    const res = await api.get('/workers', { params: { pageSize: 200, keyword: workerKeyword.value || undefined, team_id: teamFilter.value || undefined } });
    workers.value = res.data.items;
  } finally { loading.value = false; }
}
async function loadAll() {
  await loadTeams();
  await loadWorkers();
}

function openTeam(row?: any) {
  Object.assign(teamDialog, { visible: true, id: row?.id || null, name: row?.name || '', leader_name: row?.leader_name || '', phone: row?.phone || '' });
}
async function saveTeam() {
  if (!teamDialog.name.trim()) return ElMessage.warning('请填写班组名称');
  const payload = { name: teamDialog.name, leader_name: teamDialog.leader_name, phone: teamDialog.phone };
  if (teamDialog.id) await api.put(`/teams/${teamDialog.id}`, payload);
  else await api.post('/teams', payload);
  ElMessage.success('已保存');
  teamDialog.visible = false;
  await loadTeams();
}
async function removeTeam(row: any) {
  await ElMessageBox.confirm(`确认删除班组「${row.name}」？`, '删除确认', { type: 'warning' });
  await api.delete(`/teams/${row.id}`);
  ElMessage.success('已删除');
  await loadTeams();
}

function openWorker(row?: any) {
  Object.assign(workerDialog, {
    visible: true, id: row?.id || null, name: row?.name || '', team_id: row?.team_id || null,
    id_card: row?.id_card?.includes('*') ? '' : row?.id_card || '', work_type: row?.work_type || '',
    daily_wage: row ? Number(row.daily_wage) : 0,
    entry_date: row?.entry_date ? String(row.entry_date).slice(0, 10) : '',
    leave_date: row?.leave_date ? String(row.leave_date).slice(0, 10) : '',
  });
}
async function saveWorker() {
  if (!workerDialog.name.trim()) return ElMessage.warning('请填写姓名');
  const payload: any = { ...workerDialog };
  if (!payload.id_card) payload.id_card = undefined;
  if (workerDialog.id) await api.put(`/workers/${workerDialog.id}`, payload);
  else await api.post('/workers', payload);
  ElMessage.success('已保存');
  workerDialog.visible = false;
  await loadWorkers();
}
async function removeWorker(row: any) {
  await ElMessageBox.confirm(`确认删除工人「${row.name}」？`, '删除确认', { type: 'warning' });
  await api.delete(`/workers/${row.id}`);
  ElMessage.success('已删除');
  await loadWorkers();
}

onMounted(loadAll);
</script>
