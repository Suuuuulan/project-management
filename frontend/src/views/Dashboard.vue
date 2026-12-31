<template>
  <div class="bigscreen" :class="{ 'screen-mode': screenMode }" v-loading="loading" element-loading-background="rgba(3, 10, 24, 0.78)">
    <div class="bg-grid"></div>
    <div class="bg-glow glow-a"></div>
    <div class="bg-glow glow-b"></div>

    <header class="bs-header">
      <div class="bs-brand">
        <div class="bs-logo">劳</div>
        <div>
          <h1>劳务工程运营指挥大屏</h1>
          <div class="bs-sub">LABOR ENGINEERING · OPERATION COMMAND CENTER</div>
        </div>
      </div>
      <div class="bs-actions">
        <div class="bs-clock">
          <span class="clock-date">{{ clockDate }}</span>
          <span class="clock-time">{{ clockTime }}</span>
        </div>
        <select v-model="companyId" class="bs-select" @change="load()">
          <option value="">全部公司</option>
          <option v-for="c in companies" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
        <button class="bs-btn" @click="load()">刷新</button>
        <button class="bs-btn" :class="{ primary: !screenMode }" @click="toggleScreen">{{ screenMode ? '退出大屏' : '大屏全屏' }}</button>
        <router-link v-if="!screenMode" to="/projects" class="bs-btn">项目列表</router-link>
        <router-link v-if="!screenMode && hasRole('boss', 'manager')" to="/projects/new" class="bs-btn primary">新建项目</router-link>
      </div>
    </header>

    <section class="kpi-row">
      <div v-for="(k, i) in kpiCards" :key="i" class="kpi-card" :class="k.tone">
        <div class="kpi-label">{{ k.label }}</div>
        <div class="kpi-value">{{ k.value }}</div>
        <div class="kpi-sub">{{ k.sub }}</div>
      </div>
    </section>

    <section class="bs-main">
      <!-- 左列 -->
      <div class="bs-col">
        <div class="bs-panel" style="flex: 1.05">
          <div class="panel-title"><span>施工进度排行</span><em>单位：%</em></div>
          <div ref="progressChartRef" class="chart"></div>
        </div>
        <div class="bs-panel" style="flex: 1">
          <div class="panel-title"><span>产值 · 核定 · 收款对比</span><em>单位：元</em></div>
          <div ref="valueChartRef" class="chart"></div>
        </div>
      </div>

      <!-- 中列 -->
      <div class="bs-col center-col">
        <div class="bs-panel center-hero">
          <div class="hero-gauge">
            <div ref="gaugeRef" class="chart gauge-chart"></div>
          </div>
          <div class="hero-info">
            <div class="hero-title">整体施工进度</div>
            <div class="hero-sub">{{ fmtMoney(totals.completed_quantity) }} / {{ fmtMoney(totals.total_quantity) }} ㎡</div>
            <div class="hero-stats">
              <div class="hero-stat">
                <span>项目总数</span><b>{{ totals.project_count || 0 }}</b>
              </div>
              <div class="hero-stat">
                <span>施工中</span><b class="cyan">{{ statusCounts.active || 0 }}</b>
              </div>
              <div class="hero-stat">
                <span>待核定提报</span><b class="amber">{{ totals.submitted_count || 0 }}</b>
              </div>
              <div class="hero-stat">
                <span>当前预警</span><b class="rose">{{ warnings.length }}</b>
              </div>
            </div>
            <div class="hero-chips">
              <span>待核定 <b>{{ totals.warnings_by_type?.pending_approval || 0 }}</b></span>
              <span>欠付 <b>{{ totals.warnings_by_type?.outstanding || 0 }}</b></span>
              <span>质保到期 <b>{{ totals.warnings_by_type?.warranty || 0 }}</b></span>
            </div>
          </div>
        </div>

        <div class="bs-panel project-panel" style="flex: 1">
          <div class="panel-title"><span>重点项目监控</span><em>点击行查看项目详情</em></div>
          <div class="bs-table-wrap">
            <table class="bs-table">
              <thead>
                <tr>
                  <th>项目</th>
                  <th>状态</th>
                  <th style="width: 140px">施工进度</th>
                  <th class="num">累计核定</th>
                  <th class="num">罚款/扣款</th>
                  <th class="num">应收</th>
                  <th>预警</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in sortedProjects" :key="p.id" @click="goProject(p.id)">
                  <td>
                    <div class="proj-name">{{ p.name }}</div>
                    <div class="proj-sub">{{ p.company_name }} · {{ p.manager_name || '未指定负责人' }}</div>
                  </td>
                  <td><span class="status-pill" :class="p.status">{{ STATUS_LABELS[p.status] || p.status }}</span></td>
                  <td>
                    <div class="progress-cell">
                      <div class="progress-track"><div class="progress-fill" :style="{ width: Math.min(100, Number(p.metrics.progress_pct)) + '%' }"></div></div>
                      <span>{{ p.metrics.progress_pct }}%</span>
                    </div>
                  </td>
                  <td class="num">{{ fmtMoney(p.metrics.approved_total) }}</td>
                  <td class="num" style="color:#fda4af">{{ fmtMoney(p.metrics.deductions_total) }}</td>
                  <td class="num" :class="{ danger: Number(p.metrics.receivable) > 0 }">{{ fmtMoney(p.metrics.receivable) }}</td>
                  <td>
                    <span v-if="p.metrics.warnings.length" class="warn-count">{{ p.metrics.warnings.length }} 条</span>
                    <span v-else class="ok-text">正常</span>
                  </td>
                </tr>
                <tr v-if="!sortedProjects.length">
                  <td colspan="7" class="empty-cell">暂无项目数据</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- 右列 -->
      <div class="bs-col">
        <div class="bs-panel warnings-panel" style="flex: 1">
          <div class="panel-title"><span>实时预警中心</span><em>{{ warnings.length }} 条</em></div>
          <div class="warning-scroll">
            <div v-for="(w, idx) in warnings" :key="idx" class="warning-item" :class="w.type" @click="goProject(w.project_id)">
              <div class="warn-dot"></div>
              <div class="warn-content">
                <div class="warn-proj">{{ w.project_name }}<span>{{ w.type === 'pending_approval' ? '待核定' : w.type === 'outstanding' ? '欠付' : '质保金' }}</span></div>
                <div class="warn-msg">{{ w.message }}</div>
              </div>
            </div>
            <div v-if="!warnings.length" class="empty-ok">
              <div class="ok-ring">✓</div>
              <div>当前无风险预警</div>
            </div>
          </div>
        </div>
        <div class="bs-panel" style="flex: 1">
          <div class="panel-title"><span>应收 / 欠付监控</span><em>单位：元</em></div>
          <div ref="receivableChartRef" class="chart"></div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import * as echarts from 'echarts';
import api, { fmtMoney, STATUS_LABELS } from '../api/http';
import { hasRole } from '../stores/auth';

const router = useRouter();
const loading = ref(false);
const screenMode = ref(false);
const companies = ref<any[]>([]);
const companyId = ref<number | string>('');
const data = reactive<any>({ totals: {}, warnings: [], projects: [] });

const progressChartRef = ref<HTMLElement | null>(null);
const valueChartRef = ref<HTMLElement | null>(null);
const receivableChartRef = ref<HTMLElement | null>(null);
const gaugeRef = ref<HTMLElement | null>(null);
let progressChart: echarts.ECharts | null = null;
let valueChart: echarts.ECharts | null = null;
let receivableChart: echarts.ECharts | null = null;
let gaugeChart: echarts.ECharts | null = null;

const clockDate = ref('');
const clockTime = ref('');
let clockTimer: number | undefined;
let refreshTimer: number | undefined;

const totals = computed<any>(() => data.totals || {});
const warnings = computed<any[]>(() => data.warnings || []);
const projects = computed<any[]>(() => data.projects || []);
const statusCounts = computed<any>(() => totals.value.status_counts || {});
const sortedProjects = computed(() => [...projects.value].sort((a, b) => Number(b.metrics.output_value) - Number(a.metrics.output_value)));

const kpiCards = computed(() => [
  {
    label: '项目总数', value: String(totals.value.project_count || 0), tone: 'cyan',
    sub: `施工中 ${statusCounts.value.active || 0} · 已竣工 ${statusCounts.value.completed || 0}`,
  },
  { label: '合同预估总额（元）', value: fmtMoney(totals.value.contract_amount), tone: 'blue', sub: `完成面积 ${fmtMoney(totals.value.completed_quantity)} ㎡` },
  { label: '累计产值（元）', value: fmtMoney(totals.value.output_value), tone: 'violet', sub: '按完成量 × 对甲方单价' },
  { label: '累计核定（元）', value: fmtMoney(totals.value.approved_total), tone: 'emerald', sub: `提报 ${fmtMoney(totals.value.claimed_total)} · 扣款 ${fmtMoney(totals.value.deductions_total)}` },
  { label: '累计开票（元）', value: fmtMoney(totals.value.invoiced_total), tone: 'sky', sub: `累计收款 ${fmtMoney(totals.value.paid_total)}` },
  { label: '应收（元）', value: fmtMoney(totals.value.receivable), tone: 'amber', sub: `应付进度款 ${fmtMoney(totals.value.payable)}` },
  { label: '甲方欠付（元）', value: fmtMoney(totals.value.outstanding), tone: 'rose', sub: '按进度款比例计算' },
  { label: '质保金（元）', value: fmtMoney(totals.value.warranty_amount), tone: 'teal', sub: `质保到期预警 ${totals.value.warnings_by_type?.warranty || 0} 项` },
]);

function updateClock() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  clockDate.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} 星期${'日一二三四五六'[now.getDay()]}`;
  clockTime.value = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function compactMoney(v: any) {
  const n = Number(v || 0);
  const abs = Math.abs(n);
  if (abs >= 100000000) return (n / 100000000).toFixed(2) + '亿';
  if (abs >= 10000) return (n / 10000).toFixed(1) + '万';
  return String(Math.round(n * 100) / 100);
}

function shortName(name: string, len = 9) {
  if (!name) return '';
  return name.length > len ? name.slice(0, len) + '…' : name;
}

function ensureChart(el: HTMLElement | null, existing: echarts.ECharts | null): echarts.ECharts | null {
  if (!el) return existing;
  if (existing) return existing;
  return echarts.init(el);
}

const baseTooltip = {
  trigger: 'axis',
  backgroundColor: 'rgba(5, 16, 36, 0.95)',
  borderColor: 'rgba(56, 189, 248, 0.45)',
  borderWidth: 1,
  textStyle: { color: '#e2e8f0', fontSize: 12 },
  axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(56, 189, 248, 0.06)' } },
};
const axisLineStyle = { lineStyle: { color: 'rgba(125, 211, 252, 0.25)' } };
const axisLabelStyle = { color: '#8fb7dd', fontSize: 11 };
const splitLineStyle = { lineStyle: { color: 'rgba(56, 189, 248, 0.10)', type: 'dashed' as const } };

function renderCharts() {
  const list = projects.value;

  // 1) 施工进度排行
  progressChart = ensureChart(progressChartRef.value, progressChart);
  if (progressChart) {
    const top = [...list].sort((a, b) => Number(b.metrics.progress_pct) - Number(a.metrics.progress_pct)).slice(0, 8);
    progressChart.setOption({
      tooltip: {
        ...baseTooltip,
        formatter: (params: any) => {
          const p = top[params[0].dataIndex];
          return `<b>${p?.name || ''}</b><br/>施工进度：${p?.metrics.progress_pct}%<br/>已完 ${fmtMoney(p?.metrics.completed_quantity)} / ${fmtMoney(p?.metrics.total_quantity)} ㎡`;
        },
      },
      grid: { left: 10, right: 44, top: 8, bottom: 6, containLabel: true },
      xAxis: { type: 'value', max: 100, axisLabel: { ...axisLabelStyle, formatter: '{value}%' }, splitLine: splitLineStyle, axisLine: { show: false } },
      yAxis: {
        type: 'category', inverse: true, data: top.map((p) => shortName(p.name, 10)),
        axisLabel: { color: '#c7ddf5', fontSize: 11 }, axisLine: axisLineStyle, axisTick: { show: false },
      },
      series: [{
        type: 'bar', barWidth: 11,
        data: top.map((p) => Number(p.metrics.progress_pct)),
        showBackground: true,
        backgroundStyle: { color: 'rgba(56, 189, 248, 0.08)', borderRadius: 6 },
        itemStyle: {
          borderRadius: [0, 6, 6, 0],
          color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
            { offset: 0, color: '#0ea5e9' }, { offset: 1, color: '#22d3ee' },
          ]),
        },
        label: { show: true, position: 'right', color: '#7dd3fc', fontSize: 11, formatter: '{c}%' },
      }],
    }, true);
  }

  // 2) 产值 / 核定 / 收款对比
  valueChart = ensureChart(valueChartRef.value, valueChart);
  if (valueChart) {
    const top = [...list].sort((a, b) => Number(b.metrics.output_value) - Number(a.metrics.output_value)).slice(0, 8);
    valueChart.setOption({
      tooltip: {
        ...baseTooltip,
        valueFormatter: (v: any) => `${fmtMoney(v)} 元`,
      },
      legend: { top: 0, right: 4, textStyle: { color: '#9fc3e8', fontSize: 11 }, itemWidth: 10, itemHeight: 8, itemGap: 10 },
      grid: { left: 8, right: 12, top: 30, bottom: 6, containLabel: true },
      xAxis: {
        type: 'category', data: top.map((p) => shortName(p.name, 6)),
        axisLabel: { ...axisLabelStyle, interval: 0, rotate: 22 }, axisLine: axisLineStyle, axisTick: { show: false },
      },
      yAxis: { type: 'value', axisLabel: { ...axisLabelStyle, formatter: (v: number) => compactMoney(v) }, splitLine: splitLineStyle },
      series: [
        { name: '累计产值', type: 'bar', barMaxWidth: 12, itemStyle: { color: '#38bdf8', borderRadius: [4, 4, 0, 0] }, data: top.map((p) => Number(p.metrics.output_value)) },
        { name: '累计核定', type: 'bar', barMaxWidth: 12, itemStyle: { color: '#a78bfa', borderRadius: [4, 4, 0, 0] }, data: top.map((p) => Number(p.metrics.approved_total)) },
        { name: '累计收款', type: 'bar', barMaxWidth: 12, itemStyle: { color: '#34d399', borderRadius: [4, 4, 0, 0] }, data: top.map((p) => Number(p.metrics.paid_total)) },
      ],
    }, true);
  }

  // 3) 应收 / 欠付监控
  receivableChart = ensureChart(receivableChartRef.value, receivableChart);
  if (receivableChart) {
    const top = [...list].sort((a, b) => Number(b.metrics.receivable) - Number(a.metrics.receivable)).slice(0, 8);
    receivableChart.setOption({
      tooltip: { ...baseTooltip, valueFormatter: (v: any) => `${fmtMoney(v)} 元` },
      legend: { top: 0, right: 4, textStyle: { color: '#9fc3e8', fontSize: 11 }, itemWidth: 10, itemHeight: 8, itemGap: 12 },
      grid: { left: 8, right: 12, top: 30, bottom: 6, containLabel: true },
      xAxis: {
        type: 'category', data: top.map((p) => shortName(p.name, 6)),
        axisLabel: { ...axisLabelStyle, interval: 0, rotate: 22 }, axisLine: axisLineStyle, axisTick: { show: false },
      },
      yAxis: { type: 'value', axisLabel: { ...axisLabelStyle, formatter: (v: number) => compactMoney(v) }, splitLine: splitLineStyle },
      series: [
        { name: '应收', type: 'bar', barMaxWidth: 14, itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] }, data: top.map((p) => Number(p.metrics.receivable)) },
        { name: '欠付', type: 'bar', barMaxWidth: 14, itemStyle: { color: '#fb7185', borderRadius: [4, 4, 0, 0] }, data: top.map((p) => Number(p.metrics.outstanding)) },
      ],
    }, true);
  }

  // 4) 整体进度仪表盘
  gaugeChart = ensureChart(gaugeRef.value, gaugeChart);
  if (gaugeChart) {
    gaugeChart.setOption({
      series: [{
        type: 'gauge',
        startAngle: 210, endAngle: -30, min: 0, max: 100,
        radius: '92%', center: ['50%', '56%'],
        progress: {
          show: true, width: 15, roundCap: true,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 1, 1, 0, [
              { offset: 0, color: '#2563eb' }, { offset: 0.55, color: '#22d3ee' }, { offset: 1, color: '#5eead4' },
            ]),
          },
        },
        axisLine: { roundCap: true, lineStyle: { width: 15, color: [[1, 'rgba(56, 189, 248, 0.12)']] } },
        axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, pointer: { show: false }, anchor: { show: false }, title: { show: false },
        detail: {
          valueAnimation: true, formatter: '{value}%', offsetCenter: [0, '2%'],
          color: '#67e8f9', fontSize: 34, fontWeight: 'bold',
        },
        data: [{ value: Number(totals.value.progress_pct || 0) }],
      }],
    }, true);
  }
}

async function load(silent = false) {
  if (!silent) loading.value = true;
  try {
    const res = await api.get('/dashboard', { params: { company_id: companyId.value || undefined } });
    Object.assign(data, res.data);
    await nextTick();
    renderCharts();
  } finally {
    loading.value = false;
  }
}

function goProject(id: number) {
  router.push(`/projects/${id}`);
}

function handleResize() {
  [progressChart, valueChart, receivableChart, gaugeChart].forEach((c) => c && c.resize());
}

function toggleScreen() {
  screenMode.value = !screenMode.value;
  nextTick(() => setTimeout(handleResize, 80));
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && screenMode.value) toggleScreen();
}

onMounted(async () => {
  updateClock();
  clockTimer = window.setInterval(updateClock, 1000);
  const c = await api.get('/companies');
  companies.value = c.data.items;
  await load();
  refreshTimer = window.setInterval(() => load(true), 60000);
  window.addEventListener('resize', handleResize);
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  if (clockTimer) window.clearInterval(clockTimer);
  if (refreshTimer) window.clearInterval(refreshTimer);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('keydown', onKeydown);
  [progressChart, valueChart, receivableChart, gaugeChart].forEach((c) => c && c.dispose());
});

defineExpose({ renderCharts });
</script>

<style scoped>
.bigscreen {
  position: relative;
  min-height: calc(100vh - 56px);
  padding: 16px 18px 20px;
  overflow: hidden;
  color: #e2e8f0;
  background:
    radial-gradient(1200px 500px at 50% -10%, rgba(37, 99, 235, 0.28), transparent 60%),
    radial-gradient(900px 500px at 100% 100%, rgba(8, 145, 178, 0.18), transparent 60%),
    linear-gradient(160deg, #040b18 0%, #07162e 48%, #040d1e 100%);
  font-variant-numeric: tabular-nums;
}
.bigscreen.screen-mode {
  position: fixed;
  inset: 0;
  z-index: 2000;
  min-height: 100vh;
  overflow: auto;
}
.bg-grid {
  position: absolute; inset: 0; pointer-events: none; opacity: .5;
  background-image:
    linear-gradient(rgba(56, 189, 248, 0.055) 1px, transparent 1px),
    linear-gradient(90deg, rgba(56, 189, 248, 0.055) 1px, transparent 1px);
  background-size: 42px 42px;
  mask-image: linear-gradient(to bottom, rgba(0,0,0,.9), rgba(0,0,0,.25));
}
.bg-glow { position: absolute; width: 460px; height: 460px; border-radius: 50%; filter: blur(90px); pointer-events: none; opacity: .25; }
.glow-a { top: -160px; left: -120px; background: #2563eb; }
.glow-b { bottom: -180px; right: -140px; background: #0891b2; }

.bs-header { position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 14px; }
.bs-brand { display: flex; align-items: center; gap: 12px; }
.bs-logo { width: 44px; height: 44px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 800; color: #e0f2fe; background: linear-gradient(135deg, #0ea5e9, #1d4ed8); box-shadow: 0 0 24px rgba(56, 189, 248, .45); }
.bs-brand h1 { margin: 0; font-size: 24px; letter-spacing: 3px; font-weight: 800; background: linear-gradient(90deg, #e0f2fe, #7dd3fc 55%, #5eead4); -webkit-background-clip: text; background-clip: text; color: transparent; }
.bs-sub { margin-top: 3px; font-size: 10px; letter-spacing: 2.4px; color: #5f88b3; }
.bs-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bs-clock { display: flex; flex-direction: column; align-items: flex-end; margin-right: 6px; line-height: 1.2; }
.clock-date { color: #7da7d0; font-size: 11px; }
.clock-time { color: #67e8f9; font-size: 20px; font-weight: 700; letter-spacing: 1px; }
.bs-select {
  height: 34px; padding: 0 28px 0 10px; border-radius: 8px; outline: none; cursor: pointer;
  color: #cfe8ff; background: rgba(9, 28, 56, .85); border: 1px solid rgba(56, 189, 248, .32);
  font-size: 12px; max-width: 190px;
}
.bs-select option { background: #0b1d3a; color: #dbeafe; }
.bs-btn {
  height: 34px; padding: 0 12px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
  color: #9fd3f7; background: rgba(9, 28, 56, .72); border: 1px solid rgba(56, 189, 248, .26);
  font-size: 12px; cursor: pointer; text-decoration: none; transition: all .18s ease; white-space: nowrap;
}
.bs-btn:hover { color: #fff; border-color: rgba(56, 189, 248, .7); box-shadow: 0 0 16px rgba(56, 189, 248, .22); }
.bs-btn.primary { color: #04111f; background: linear-gradient(135deg, #22d3ee, #38bdf8); border-color: transparent; font-weight: 700; }

.kpi-row { position: relative; z-index: 2; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.kpi-card {
  position: relative; overflow: hidden; padding: 11px 13px 10px; border-radius: 10px;
  background: linear-gradient(180deg, rgba(13, 38, 74, .86), rgba(7, 22, 45, .82));
  border: 1px solid rgba(56, 189, 248, .18);
  box-shadow: inset 0 1px 0 rgba(148, 210, 255, .08), 0 8px 24px rgba(0, 0, 0, .18);
}
.kpi-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: #38bdf8; opacity: .9; }
.kpi-card::after { content: ''; position: absolute; right: -24px; top: -24px; width: 70px; height: 70px; border-radius: 50%; background: rgba(56, 189, 248, .1); filter: blur(6px); }
.kpi-label { font-size: 11px; color: #7da7d0; margin-bottom: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kpi-value { font-size: 20px; font-weight: 800; color: #7dd3fc; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kpi-sub { margin-top: 4px; font-size: 10px; color: #5d83a9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kpi-card.blue::before { background: #60a5fa; } .kpi-card.blue .kpi-value { color: #93c5fd; }
.kpi-card.violet::before { background: #a78bfa; } .kpi-card.violet .kpi-value { color: #c4b5fd; }
.kpi-card.emerald::before { background: #34d399; } .kpi-card.emerald .kpi-value { color: #6ee7b7; }
.kpi-card.sky::before { background: #38bdf8; } .kpi-card.sky .kpi-value { color: #7dd3fc; }
.kpi-card.amber::before { background: #f59e0b; } .kpi-card.amber .kpi-value { color: #fcd34d; }
.kpi-card.rose::before { background: #fb7185; } .kpi-card.rose .kpi-value { color: #fda4af; }
.kpi-card.teal::before { background: #2dd4bf; } .kpi-card.teal .kpi-value { color: #5eead4; }

.bs-main { position: relative; z-index: 2; display: grid; grid-template-columns: 1.02fr 1.5fr 1.08fr; gap: 12px; align-items: stretch; }
.bs-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.center-col { min-width: 0; }
.bs-panel {
  position: relative; min-width: 0; border-radius: 10px; padding: 10px 12px 8px;
  background: linear-gradient(180deg, rgba(10, 30, 60, .78), rgba(5, 18, 38, .82));
  border: 1px solid rgba(56, 189, 248, .16);
  box-shadow: inset 0 0 28px rgba(14, 116, 144, .06), 0 8px 28px rgba(0, 0, 0, .16);
  display: flex; flex-direction: column;
}
.bs-panel::before, .bs-panel::after {
  content: ''; position: absolute; width: 12px; height: 12px; pointer-events: none; opacity: .8;
}
.bs-panel::before { left: -1px; top: -1px; border-left: 2px solid #22d3ee; border-top: 2px solid #22d3ee; border-top-left-radius: 10px; }
.bs-panel::after { right: -1px; bottom: -1px; border-right: 2px solid #22d3ee; border-bottom: 2px solid #22d3ee; border-bottom-right-radius: 10px; }
.panel-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 700; color: #bae6fd; margin-bottom: 6px; letter-spacing: .4px; }
.panel-title span::before { content: ''; display: inline-block; width: 3px; height: 12px; margin-right: 7px; border-radius: 2px; background: linear-gradient(#22d3ee, #2563eb); vertical-align: -1px; }
.panel-title em { font-style: normal; font-weight: 400; font-size: 10px; color: #5d83a9; }
.chart { width: 100%; height: 235px; flex: 1; min-height: 200px; }

.center-hero { flex-direction: row !important; align-items: center; gap: 8px; min-height: 205px; flex: 0 0 auto !important; }
.hero-gauge { width: 210px; height: 190px; flex-shrink: 0; }
.gauge-chart { height: 190px; min-height: 190px; }
.hero-info { flex: 1; min-width: 0; padding: 4px 6px 4px 0; }
.hero-title { font-size: 15px; font-weight: 700; color: #e0f2fe; }
.hero-sub { margin-top: 4px; font-size: 12px; color: #6f9bc4; }
.hero-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
.hero-stat { background: rgba(8, 28, 56, .7); border: 1px solid rgba(56, 189, 248, .14); border-radius: 8px; padding: 8px 10px; }
.hero-stat span { display: block; font-size: 10px; color: #6f9bc4; margin-bottom: 3px; }
.hero-stat b { font-size: 19px; color: #bae6fd; }
.hero-stat b.cyan { color: #22d3ee; } .hero-stat b.amber { color: #fbbf24; } .hero-stat b.rose { color: #fb7185; }
.hero-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.hero-chips span { font-size: 11px; color: #8fb7dd; background: rgba(56, 189, 248, .08); border: 1px solid rgba(56, 189, 248, .16); padding: 4px 8px; border-radius: 20px; }
.hero-chips b { color: #67e8f9; }

.project-panel { flex: 1; min-height: 320px; }
.bs-table-wrap { flex: 1; overflow: auto; min-height: 0; max-height: 430px; }
.bs-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.bs-table th { position: sticky; top: 0; z-index: 1; text-align: left; padding: 8px 8px; color: #6f9bc4; font-weight: 500; font-size: 11px; background: #081c38; border-bottom: 1px solid rgba(56, 189, 248, .16); white-space: nowrap; }
.bs-table td { padding: 8px 8px; border-bottom: 1px dashed rgba(56, 189, 248, .10); color: #c7ddf5; vertical-align: middle; }
.bs-table tbody tr { cursor: pointer; transition: background .15s ease; }
.bs-table tbody tr:hover { background: rgba(56, 189, 248, .08); }
.bs-table .num { text-align: right; white-space: nowrap; }
.bs-table .danger { color: #fda4af; font-weight: 600; }
.proj-name { font-weight: 600; color: #e0f2fe; max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.proj-sub { font-size: 10px; color: #5d83a9; margin-top: 2px; max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.status-pill { display: inline-block; padding: 2px 7px; border-radius: 10px; font-size: 10px; color: #93c5fd; background: rgba(59, 130, 246, .16); border: 1px solid rgba(59, 130, 246, .28); white-space: nowrap; }
.status-pill.active { color: #6ee7b7; background: rgba(16, 185, 129, .14); border-color: rgba(16, 185, 129, .3); }
.status-pill.completed { color: #fcd34d; background: rgba(245, 158, 11, .12); border-color: rgba(245, 158, 11, .28); }
.progress-cell { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #7dd3fc; white-space: nowrap; }
.progress-track { flex: 1; height: 6px; border-radius: 4px; background: rgba(56, 189, 248, .14); overflow: hidden; }
.progress-fill { height: 100%; border-radius: 4px; background: linear-gradient(90deg, #2563eb, #22d3ee); }
.warn-count { display: inline-block; padding: 2px 7px; font-size: 10px; border-radius: 10px; color: #fecdd3; background: rgba(244, 63, 94, .16); border: 1px solid rgba(244, 63, 94, .32); white-space: nowrap; }
.ok-text { font-size: 10px; color: #34d399; }
.empty-cell { text-align: center; color: #5d83a9; padding: 30px 0 !important; }

.warnings-panel { flex: 1; min-height: 230px; max-height: 400px; }
.warning-scroll { flex: 1; overflow-y: auto; padding-right: 2px; min-height: 140px; }
.warning-item { display: flex; gap: 9px; align-items: flex-start; padding: 8px 9px; margin-bottom: 7px; border-radius: 8px; background: rgba(12, 34, 64, .65); border: 1px solid rgba(56, 189, 248, .12); cursor: pointer; transition: all .15s ease; }
.warning-item:hover { border-color: rgba(56, 189, 248, .42); transform: translateX(2px); }
.warning-item.pending_approval { border-left: 3px solid #38bdf8; }
.warning-item.outstanding { border-left: 3px solid #fb7185; }
.warning-item.warranty { border-left: 3px solid #f59e0b; }
.warn-dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 5px; flex-shrink: 0; background: #38bdf8; box-shadow: 0 0 8px currentColor; }
.warning-item.outstanding .warn-dot { background: #fb7185; }
.warning-item.warranty .warn-dot { background: #f59e0b; }
.warn-content { min-width: 0; }
.warn-proj { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; font-weight: 600; color: #dbeafe; }
.warn-proj span { font-size: 9px; font-weight: 500; padding: 1px 5px; border-radius: 6px; color: #7dd3fc; background: rgba(56, 189, 248, .12); }
.warning-item.outstanding .warn-proj span { color: #fecdd3; background: rgba(244, 63, 94, .14); }
.warning-item.warranty .warn-proj span { color: #fde68a; background: rgba(245, 158, 11, .14); }
.warn-msg { margin-top: 3px; font-size: 11px; color: #8fb7dd; line-height: 1.45; }
.empty-ok { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 34px 0; color: #6ee7b7; font-size: 12px; }
.ok-ring { width: 36px; height: 36px; border-radius: 50%; border: 1px solid rgba(52, 211, 153, .5); display: flex; align-items: center; justify-content: center; font-size: 18px; background: rgba(16, 185, 129, .1); }

:deep(.el-loading-spinner .path) { stroke: #22d3ee; }
:deep(.el-loading-text) { color: #7dd3fc; }

@media (max-width: 1400px) {
  .kpi-row { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .bs-main { grid-template-columns: 1fr 1.25fr 1fr; }
}
@media (max-width: 1100px) {
  .bs-main { grid-template-columns: 1fr; }
  .chart { height: 240px; }
  .center-hero { flex-direction: column !important; }
  .hero-gauge { width: 100%; }
  .hero-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 680px) {
  .bigscreen { padding: 10px; }
  .bs-brand h1 { font-size: 17px; letter-spacing: 1px; }
  .bs-sub { display: none; }
  .kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kpi-value { font-size: 16px; }
  .bs-actions { width: 100%; }
  .bs-clock { align-items: flex-start; margin-right: auto; }
  .bs-select { max-width: 135px; }
}
</style>
