<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">用户管理</h2>
        <div class="muted">老板全权限；管理人员利润查看权限可配置；技术人员管图纸与区域；项目经理仅看自己项目</div>
      </div>
      <el-button type="primary" :icon="Plus" @click="openUser()">新增用户</el-button>
    </div>
    <div class="card">
      <div class="table-wrap">
        <el-table :data="items" v-loading="loading" stripe>
          <el-table-column prop="username" label="用户名" width="130" />
          <el-table-column prop="real_name" label="姓名" width="120" />
          <el-table-column label="角色" width="130"><template #default="{ row }"><el-tag size="small">{{ ROLE_LABELS[row.role] }}</el-tag></template></el-table-column>
          <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag size="small" :type="row.is_active ? 'success' : 'info'">{{ row.is_active ? '启用' : '停用' }}</el-tag></template></el-table-column>
          <el-table-column label="可看利润" width="100"><template #default="{ row }">{{ row.can_view_profit ? '是' : '否' }}</template></el-table-column>
          <el-table-column label="创建时间" min-width="150"><template #default="{ row }">{{ String(row.created_at).slice(0, 16).replace('T', ' ') }}</template></el-table-column>
          <el-table-column label="操作" width="150">
            <template #default="{ row }">
              <el-button link type="primary" @click="openUser(row)">编辑</el-button>
              <el-button link type="danger" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="dialog.visible" :title="dialog.id ? '编辑用户' : '新增用户'" width="460px" append-to-body>
      <el-form label-width="100px">
        <el-form-item label="用户名" required><el-input v-model="dialog.username" :disabled="!!dialog.id" /></el-form-item>
        <el-form-item label="姓名" required><el-input v-model="dialog.real_name" /></el-form-item>
        <el-form-item label="角色" required>
          <el-select v-model="dialog.role" style="width:100%">
            <el-option v-for="(label, key) in ROLE_LABELS" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
        <el-form-item :label="dialog.id ? '重置密码' : '初始密码'" :required="!dialog.id">
          <el-input v-model="dialog.password" type="password" show-password :placeholder="dialog.id ? '留空则不修改' : '至少6位'" />
        </el-form-item>
        <el-form-item label="启用账号"><el-switch v-model="dialog.is_active" :disabled="dialog.id === currentUserId" /></el-form-item>
        <el-form-item label="可看利润汇总"><el-switch v-model="dialog.can_view_profit" :disabled="dialog.role === 'boss'" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="dialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import api, { ROLE_LABELS } from '../api/http';
import { authState } from '../stores/auth';

const loading = ref(false);
const saving = ref(false);
const items = ref<any[]>([]);
const currentUserId = authState.user?.id;
const dialog = reactive<any>({ visible: false, id: null, username: '', real_name: '', password: '', role: 'manager', is_active: true, can_view_profit: false });

async function load() {
  loading.value = true;
  try {
    const res = await api.get('/users', { params: { pageSize: 100 } });
    items.value = res.data.items;
  } finally { loading.value = false; }
}

function openUser(row?: any) {
  Object.assign(dialog, {
    visible: true, id: row?.id || null, username: row?.username || '', real_name: row?.real_name || '',
    password: '', role: row?.role || 'manager', is_active: row ? row.is_active : true,
    can_view_profit: row ? row.can_view_profit : false,
  });
}
async function save() {
  if (!dialog.username || !dialog.real_name || !dialog.role) return ElMessage.warning('请填写用户名、姓名和角色');
  if (!dialog.id && (!dialog.password || dialog.password.length < 6)) return ElMessage.warning('初始密码至少6位');
  saving.value = true;
  try {
    const payload: any = {
      username: dialog.username, real_name: dialog.real_name, role: dialog.role,
      is_active: dialog.is_active, can_view_profit: dialog.can_view_profit,
    };
    if (dialog.password) payload.password = dialog.password;
    if (dialog.id) await api.put(`/users/${dialog.id}`, payload);
    else await api.post('/users', payload);
    ElMessage.success('已保存');
    dialog.visible = false;
    await load();
  } finally { saving.value = false; }
}
async function remove(row: any) {
  await ElMessageBox.confirm(`确认删除用户「${row.real_name}」？`, '删除确认', { type: 'warning' });
  await api.delete(`/users/${row.id}`);
  ElMessage.success('已删除');
  await load();
}

onMounted(load);
</script>
