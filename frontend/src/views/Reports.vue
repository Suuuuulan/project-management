<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">项目利润简表</h2>
        <div class="muted">利润 = 累计核定 − 罚款/扣款 − 班组包干成本 − 日工成本 − 垫付材料</div>
      </div>
      <div class="action-row">
        <el-select v-model="companyId" clearable placeholder="全部公司" style="width:200px" @change="load">
          <el-option v-for="c in companies" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
        <el-button :icon="Refresh" @click="load">刷新</el-button>
      </div>
    </div>

    <el-alert v-if="forbidden" type="warning" :closable="false" show-icon title="当前账号未开通利润汇总查看权限，请联系老板在用户管理中开启" />

    <template v-else>
      <div class="stat-grid" v-loading="loading" style="margin-bottom:16px">
        <div class="stat-card"><div class="label">净核定收入</div><div class="value">{{ fmtMoney(totals.net_approved_total) }}</div><div class="sub">核定 {{ fmtMoney(totals.approved_total) }} · 扣款 {{ fmtMoney(totals.deductions_total) }}</div></div>
        <div class="stat-card"><div class="label">总成本</div><div class="value">{{ fmtMoney(totals.total_cost) }}</div><div class="sub">包干 {{ fmtMoney(totals.package_cost) }} · 日工 {{ fmtMoney(totals.day_cost) }} · 垫付 {{ fmtMoney(totals.material_cost) }}</div></div>
        <div class="stat-card"><div class="label">利润</div><div class="value" :style="{ color: Number(totals.profit) < 0 ? '#dc2626' : '#059669' }">{{ fmtMoney(totals.profit) }}</div><div class="sub">利润率 {{ totals.profit_margin || 0 }}%</div></div>
        <div class="stat-card"><div class="label">应收</div><div class="value">{{ fmtMoney(totals.receivable) }}</div></div>
      </div>

      <div class="card">
        <div class="card-title">公司汇总</div>
        <div class="table-wrap">
          <el-table :data="companiesData" size="small" stripe border style="min-width: 900px">
            <el-table-column prop="company_name" label="公司" min-width="170" />
            <el-table-column prop="project_count" label="项目数" width="70" align="right" />
            <el-table-column label="合同额" align="right" min-width="110"><template #default="{ row }">{{ fmtMoney(row.contract_amount) }}</template></el-table-column>
            <el-table-column label="累计产值" align="right" min-width="110"><template #default="{ row }">{{ fmtMoney(row.output_value) }}</template></el-table-column>
            <el-table-column label="累计核定" align="right" min-width="110"><template #default="{ row }">{{ fmtMoney(row.approved_total) }}</template></el-table-column>
            <el-table-column label="罚款/扣款" align="right" min-width="100"><template #default="{ row }"><span style="color:#dc2626">{{ fmtMoney(row.deductions_total) }}</span></template></el-table-column>
            <el-table-column label="净核定" align="right" min-width="110"><template #default="{ row }">{{ fmtMoney(row.net_approved_total) }}</template></el-table-column>
            <el-table-column label="总成本" align="right" min-width="110"><template #default="{ row }">{{ fmtMoney(row.total_cost) }}</template></el-table-column>
            <el-table-column label="利润" align="right" min-width="110"><template #default="{ row }"><span class="money" :style="{ color: Number(row.profit) < 0 ? '#dc2626' : '#059669' }">{{ fmtMoney(row.profit) }}</span></template></el-table-column>
            <el-table-column label="利润率" width="80" align="right"><template #default="{ row }">{{ row.profit_margin }}%</template></el-table-column>
            <el-table-column label="应收" align="right" min-width="100"><template #default="{ row }">{{ fmtMoney(row.receivable) }}</template></el-table-column>
          </el-table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">项目利润明细</div>
        <div class="table-wrap">
          <el-table :data="items" v-loading="loading" size="small" stripe style="min-width: 1200px">
            <el-table-column label="项目" min-width="170" fixed>
              <template #default="{ row }"><a style="color:#2563eb;cursor:pointer" @click="$router.push(`/projects/${row.project_id}`)">{{ row.project_name }}</a><div class="muted">{{ row.company_name }}</div></template>
            </el-table-column>
            <el-table-column label="合同额" align="right" min-width="105"><template #default="{ row }">{{ fmtMoney(row.contract_amount) }}</template></el-table-column>
            <el-table-column label="累计产值" align="right" min-width="105"><template #default="{ row }">{{ fmtMoney(row.output_value) }}</template></el-table-column>
            <el-table-column label="累计核定" align="right" min-width="105"><template #default="{ row }">{{ fmtMoney(row.approved_total) }}</template></el-table-column>
            <el-table-column label="罚款/扣款" align="right" min-width="95"><template #default="{ row }"><span style="color:#dc2626">{{ fmtMoney(row.deductions_total) }}</span></template></el-table-column>
            <el-table-column label="净核定" align="right" min-width="105"><template #default="{ row }">{{ fmtMoney(row.net_approved_total) }}</template></el-table-column>
            <el-table-column label="包干成本" align="right" min-width="100"><template #default="{ row }">{{ fmtMoney(row.package_cost) }}</template></el-table-column>
            <el-table-column label="日工成本" align="right" min-width="95"><template #default="{ row }">{{ fmtMoney(row.day_cost) }}</template></el-table-column>
            <el-table-column label="垫付材料" align="right" min-width="95"><template #default="{ row }">{{ fmtMoney(row.material_cost) }}</template></el-table-column>
            <el-table-column label="利润" align="right" min-width="105"><template #default="{ row }"><span class="money" :style="{ color: Number(row.profit) < 0 ? '#dc2626' : '#059669' }">{{ fmtMoney(row.profit) }}</span></template></el-table-column>
            <el-table-column label="利润率" width="80" align="right"><template #default="{ row }">{{ row.profit_margin }}%</template></el-table-column>
            <el-table-column label="应收" align="right" min-width="100"><template #default="{ row }">{{ fmtMoney(row.receivable) }}</template></el-table-column>
          </el-table>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';

const loading = ref(false);
const forbidden = ref(false);
const companyId = ref<number | undefined>(undefined);
const companies = ref<any[]>([]);
const companiesData = ref<any[]>([]);
const items = ref<any[]>([]);
const totals = reactive<any>({});

async function load() {
  loading.value = true;
  forbidden.value = false;
  try {
    const res = await api.get('/reports/project-profit', { params: { company_id: companyId.value || undefined }, skipErrorMessage: true } as any);
    items.value = res.data.items;
    companiesData.value = res.data.companies;
    Object.assign(totals, res.data.totals);
  } catch (e: any) {
    if (e.response?.status === 403) forbidden.value = true;
  } finally { loading.value = false; }
}

onMounted(async () => {
  const c = await api.get('/companies').catch(() => ({ data: { items: [] } }));
  companies.value = c.data.items;
  await load();
});
</script>
