<template>
  <div class="page" v-loading="loading">
    <div class="page-header">
      <div class="action-row">
        <el-button text :icon="ArrowLeft" @click="$router.push('/teams')">返回班组工人</el-button>
        <h2 class="page-title">{{ data.worker?.name || '工人详情' }}</h2>
        <el-tag v-if="data.worker?.team_name">{{ data.worker.team_name }}</el-tag>
      </div>
    </div>

    <div class="card" v-if="data.worker">
      <el-descriptions :column="3" border size="small">
        <el-descriptions-item label="姓名">{{ data.worker.name }}</el-descriptions-item>
        <el-descriptions-item label="班组">{{ data.worker.team_name || '-' }}</el-descriptions-item>
        <el-descriptions-item label="工种">{{ data.worker.work_type || '-' }}</el-descriptions-item>
        <el-descriptions-item label="身份证号">{{ data.worker.id_card_masked || '-' }}</el-descriptions-item>
        <el-descriptions-item label="日薪">{{ fmtMoney(data.worker.daily_wage) }} 元/天</el-descriptions-item>
        <el-descriptions-item label="进场日期">{{ data.worker.entry_date ? String(data.worker.entry_date).slice(0, 10) : '-' }}</el-descriptions-item>
      </el-descriptions>
    </div>

    <div class="stat-grid" style="margin-bottom:16px">
      <div class="stat-card"><div class="label">日工应得（元）</div><div class="value">{{ fmtMoney(data.summary?.day_work_due) }}</div></div>
      <div class="stat-card"><div class="label">已发工资（元）</div><div class="value">{{ fmtMoney(data.summary?.wage_paid) }}</div></div>
      <div class="stat-card"><div class="label">借支（元）</div><div class="value">{{ fmtMoney(data.summary?.advance) }}</div></div>
      <div class="stat-card"><div class="label">个人未发余额（元）</div><div class="value" style="color:#dc2626">{{ fmtMoney(data.summary?.balance) }}</div></div>
    </div>
    <el-alert type="info" :closable="false" show-icon :title="data.summary?.note || '包干产值按班组统一结算'" style="margin-bottom:16px" />

    <div class="card">
      <div class="card-title">出勤与产值记录（哪天在哪干、创造多少）</div>
      <div class="table-wrap">
        <el-table :data="data.attendance" size="small" stripe style="min-width: 820px">
          <el-table-column label="日期" width="105"><template #default="{ row }">{{ String(row.work_date).slice(0, 10) }}</template></el-table-column>
          <el-table-column prop="project_name" label="项目" min-width="150" show-overflow-tooltip />
          <el-table-column label="区域" min-width="150"><template #default="{ row }">{{ row.building_name ? `${row.building_name}/${row.floor_name}/${row.zone_name}` : '-' }}</template></el-table-column>
          <el-table-column prop="work_type" label="工种" width="100"><template #default="{ row }">{{ row.work_type || '-' }}</template></el-table-column>
          <el-table-column label="出勤天数" width="85" align="right"><template #default="{ row }">{{ row.days }}</template></el-table-column>
          <el-table-column label="日薪" width="95" align="right"><template #default="{ row }">{{ fmtMoney(row.daily_wage) }}</template></el-table-column>
          <el-table-column label="应得金额" width="105" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
          <el-table-column prop="note" label="备注" min-width="100" show-overflow-tooltip />
        </el-table>
      </div>
    </div>

    <div class="card">
      <div class="card-title">工资发放 / 借支历史</div>
      <div class="table-wrap">
        <el-table :data="data.payments" size="small" stripe style="min-width: 720px">
          <el-table-column label="日期" width="105"><template #default="{ row }">{{ String(row.pay_date).slice(0, 10) }}</template></el-table-column>
          <el-table-column prop="project_name" label="项目" min-width="150" />
          <el-table-column label="类型" width="80"><template #default="{ row }"><el-tag size="small" :type="row.pay_type === 'wage' ? 'success' : 'warning'">{{ row.pay_type === 'wage' ? '工资' : '借支' }}</el-tag></template></el-table-column>
          <el-table-column label="金额" width="110" align="right"><template #default="{ row }"><span class="money">{{ fmtMoney(row.amount) }}</span></template></el-table-column>
          <el-table-column prop="method" label="方式" width="90" />
          <el-table-column prop="handler_name" label="经手人" width="90" />
          <el-table-column prop="note" label="备注" min-width="120" />
        </el-table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';

const route = useRoute();
const loading = ref(false);
const data = reactive<any>({ worker: null, attendance: [], payments: [], summary: {} });

onMounted(async () => {
  loading.value = true;
  try {
    const res = await api.get(`/workers/${route.params.id}`);
    Object.assign(data, res.data);
  } finally { loading.value = false; }
});
</script>
