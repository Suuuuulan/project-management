<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">公司管理</h2>
        <div class="muted">多家签约公司共用一个系统，报表可按公司筛选</div>
      </div>
      <el-button type="primary" :icon="Plus" @click="openCompany()">新增公司</el-button>
    </div>
    <div class="card">
      <el-table :data="items" v-loading="loading" stripe>
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="name" label="公司名称" min-width="220" />
        <el-table-column label="创建时间" width="180"><template #default="{ row }">{{ String(row.created_at).slice(0, 19).replace('T', ' ') }}</template></el-table-column>
        <el-table-column label="操作" width="100"><template #default="{ row }"><el-button link type="primary" @click="openCompany(row)">编辑</el-button></template></el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="dialog.visible" :title="dialog.id ? '编辑公司' : '新增公司'" width="420px" append-to-body>
      <el-form label-width="85px">
        <el-form-item label="公司名称" required><el-input v-model="dialog.name" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="dialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import api from '../api/http';

const loading = ref(false);
const saving = ref(false);
const items = ref<any[]>([]);
const dialog = reactive<any>({ visible: false, id: null, name: '' });

async function load() {
  loading.value = true;
  try {
    const res = await api.get('/companies');
    items.value = res.data.items;
  } finally { loading.value = false; }
}
function openCompany(row?: any) {
  dialog.id = row?.id || null;
  dialog.name = row?.name || '';
  dialog.visible = true;
}
async function save() {
  if (!dialog.name.trim()) return ElMessage.warning('请填写公司名称');
  saving.value = true;
  try {
    if (dialog.id) await api.put(`/companies/${dialog.id}`, { name: dialog.name });
    else await api.post('/companies', { name: dialog.name });
    ElMessage.success('已保存');
    dialog.visible = false;
    await load();
  } finally { saving.value = false; }
}
onMounted(load);
</script>
