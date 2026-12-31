<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">{{ isEdit ? '编辑项目' : '新建项目' }}</h2>
        <div class="muted">基本信息 + 合同单价 + 付款条款一页录入</div>
      </div>
      <el-button @click="$router.back()">返回</el-button>
    </div>

    <div class="card" v-loading="loading">
      <div class="card-title">项目基本信息</div>
      <el-form :model="form" label-width="110px">
        <div class="form-grid">
          <el-form-item label="项目名称" required><el-input v-model="form.name" placeholder="如：滨江壹号院劳务分包工程" /></el-form-item>
          <el-form-item label="签约公司" required>
            <el-select v-model="form.company_id" placeholder="选择公司" style="width:100%">
              <el-option v-for="c in companies" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="甲方名称"><el-input v-model="form.client_name" /></el-form-item>
          <el-form-item label="项目地点"><el-input v-model="form.location" /></el-form-item>
          <el-form-item label="项目负责人">
            <el-select v-model="form.manager_user_id" placeholder="选择负责人" clearable style="width:100%">
              <el-option v-for="u in managers" :key="u.id" :label="`${u.real_name}（${ROLE_LABELS[u.role]}）`" :value="u.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="项目状态">
            <el-select v-model="form.status" style="width:100%">
              <el-option v-for="(label, key) in STATUS_LABELS" :key="key" :label="label" :value="key" />
            </el-select>
          </el-form-item>
          <el-form-item label="开工日期"><el-date-picker v-model="form.start_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
          <el-form-item label="预计竣工日期"><el-date-picker v-model="form.expected_end_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
          <el-form-item label="实际竣工日期"><el-date-picker v-model="form.completion_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
        </div>
      </el-form>

      <el-divider />
      <div class="card-title">合同与付款条款</div>
      <el-form :model="contract" label-width="110px">
        <div class="form-grid">
          <el-form-item label="合同编号"><el-input v-model="contract.contract_no" /></el-form-item>
          <el-form-item label="签订日期"><el-date-picker v-model="contract.signed_date" type="date" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item>
          <el-form-item label="进度款比例(%)"><el-input-number v-model="contract.progress_pay_ratio" :min="0" :max="100" :precision="2" style="width:100%" /></el-form-item>
          <el-form-item label="竣工付款比例(%)"><el-input-number v-model="contract.completion_pay_ratio" :min="0" :max="100" :precision="2" style="width:100%" /></el-form-item>
          <el-form-item label="质保金比例(%)"><el-input-number v-model="contract.warranty_ratio" :min="0" :max="100" :precision="2" style="width:100%" /></el-form-item>
          <el-form-item label="质保期限(月)"><el-input-number v-model="contract.warranty_months" :min="0" :step="1" style="width:100%" /></el-form-item>
          <el-form-item label="备注" class="full"><el-input v-model="contract.note" type="textarea" :rows="2" /></el-form-item>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin:8px 0">
          <div style="font-weight:600">对甲方工种单价（元/㎡）</div>
          <el-button size="small" :icon="Plus" @click="contract.items.push({ work_type: '', unit_price: 0 })">添加工种</el-button>
        </div>
        <div class="table-wrap">
          <el-table :data="contract.items" border size="small">
            <el-table-column label="工种名称" min-width="200">
              <template #default="{ row }"><el-input v-model="row.work_type" placeholder="如 混凝土地面" /></template>
            </el-table-column>
            <el-table-column label="对甲方单价（元/㎡）" width="220">
              <template #default="{ row }"><el-input-number v-model="row.unit_price" :min="0" :precision="2" :step="1" style="width:100%" /></template>
            </el-table-column>
            <el-table-column label="操作" width="90">
              <template #default="{ $index }"><el-button link type="danger" @click="contract.items.splice($index, 1)">删除</el-button></template>
            </el-table-column>
          </el-table>
        </div>
      </el-form>

      <div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end">
        <el-button @click="$router.back()">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">{{ isEdit ? '保存修改' : '创建项目' }}</el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import api, { ROLE_LABELS, STATUS_LABELS } from '../api/http';

const route = useRoute();
const router = useRouter();
const isEdit = computed(() => !!route.params.id);
const loading = ref(false);
const saving = ref(false);
const companies = ref<any[]>([]);
const managers = ref<any[]>([]);

const form = reactive<any>({
  name: '', location: '', client_name: '', company_id: undefined, manager_user_id: undefined,
  status: 'active', start_date: '', expected_end_date: '', completion_date: '',
});
const contract = reactive<any>({
  contract_no: '', signed_date: '', progress_pay_ratio: 70, completion_pay_ratio: 20,
  warranty_ratio: 5, warranty_months: 12, note: '',
  items: [
    { work_type: '混凝土地面', unit_price: 0 },
    { work_type: '内墙抹灰', unit_price: 0 },
  ],
});

async function loadOptions() {
  const [c, u] = await Promise.all([api.get('/companies'), api.get('/users/options').catch(() => ({ data: { items: [] } }))]);
  companies.value = c.data.items;
  managers.value = u.data.items;
}

async function submit() {
  if (!form.name || !form.company_id) return ElMessage.warning('请填写项目名称和签约公司');
  if (contract.items.some((i: any) => !i.work_type)) return ElMessage.warning('工种名称不能为空');
  saving.value = true;
  try {
    const payload = { ...form, contract: { ...contract, items: contract.items.map((i: any) => ({ work_type: i.work_type.trim(), unit_price: Number(i.unit_price || 0) })) } };
    if (isEdit.value) {
      const id = route.params.id;
      await api.put(`/projects/${id}`, form);
      await api.put(`/projects/${id}/contract`, payload.contract);
      ElMessage.success('项目已更新');
      router.push(`/projects/${id}`);
    } else {
      const res = await api.post('/projects', payload);
      ElMessage.success('项目创建成功');
      router.push(`/projects/${res.data.id}`);
    }
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  loading.value = true;
  try {
    await loadOptions();
    if (isEdit.value) {
      const res = await api.get(`/projects/${route.params.id}`);
      const p = res.data;
      Object.assign(form, {
        name: p.name, location: p.location || '', client_name: p.client_name || '', company_id: p.company_id,
        manager_user_id: p.manager_user_id, status: p.status, start_date: p.start_date || '',
        expected_end_date: p.expected_end_date || '', completion_date: p.completion_date || '',
      });
      if (p.contract) {
        Object.assign(contract, {
          contract_no: p.contract.contract_no || '', signed_date: p.contract.signed_date || '',
          progress_pay_ratio: Number(p.contract.progress_pay_ratio), completion_pay_ratio: Number(p.contract.completion_pay_ratio),
          warranty_ratio: Number(p.contract.warranty_ratio), warranty_months: Number(p.contract.warranty_months),
          note: p.contract.note || '',
          items: p.contract.items.map((i: any) => ({ work_type: i.work_type, unit_price: Number(i.unit_price) })),
        });
        if (!contract.items.length) {
          contract.items = [{ work_type: '混凝土地面', unit_price: 0 }, { work_type: '内墙抹灰', unit_price: 0 }];
        }
      }
    }
  } finally {
    loading.value = false;
  }
});
</script>
