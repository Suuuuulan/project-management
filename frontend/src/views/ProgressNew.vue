<template>
  <div class="page progress-page mobile-big">
    <div class="page-header">
      <div>
        <h2 class="page-title">进度提报</h2>
        <div class="muted">手机端优化 · 选区域选班组 · 面积与百分比互算</div>
      </div>
      <el-button text :icon="ArrowLeft" @click="$router.back()">返回</el-button>
    </div>

    <div class="card" v-loading="loading">
      <el-form label-position="top">
        <el-form-item label="项目" required>
          <el-select v-model="form.project_id" placeholder="选择项目" style="width:100%" @change="onProjectChange">
            <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
          </el-select>
        </el-form-item>

        <el-form-item label="施工区域（楼栋 / 楼层 / 区域）" required>
          <el-select v-model="form.zone_id" placeholder="请选择区域" filterable style="width:100%" :disabled="!form.project_id">
            <el-option v-for="z in zones" :key="z.id" :label="`${z.building_name} / ${z.floor_name} / ${z.name} · ${z.work_type}`" :value="z.id" />
          </el-select>
          <div v-if="selectedZone" class="zone-info">
            <span>图纸总量 {{ fmtMoney(selectedZone.total_quantity) }} ㎡</span>
            <span>已完成 {{ fmtMoney(selectedZone.completed_quantity) }} ㎡</span>
            <span>剩余 <strong>{{ fmtMoney(Number(selectedZone.total_quantity) - Number(selectedZone.completed_quantity)) }}</strong> ㎡</span>
          </div>
        </el-form-item>

        <el-form-item label="录入方式">
          <el-radio-group v-model="form.mode" size="large">
            <el-radio-button value="area">按完成面积</el-radio-button>
            <el-radio-button value="percent">按完成百分比</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="form.mode === 'area'" label="本次完成面积（㎡）" required>
          <el-input-number v-model="form.completed_quantity" :min="0" :precision="2" :step="1" size="large" style="width:100%" placeholder="输入面积" />
          <div class="quick-btns">
            <el-button v-for="p in [25, 50, 75, 100]" :key="p" size="small" @click="setPercent(p)">完成 {{ p }}%</el-button>
          </div>
        </el-form-item>
        <el-form-item v-else label="本次完成百分比（%）" required>
          <el-input-number v-model="form.percent" :min="0" :max="100" :precision="2" :step="5" size="large" style="width:100%" placeholder="输入百分比" />
          <div class="quick-btns">
            <el-button v-for="p in [25, 50, 75, 100]" :key="p" size="small" @click="form.percent = p">{{ p }}%</el-button>
          </div>
        </el-form-item>

        <div class="calc-preview" v-if="selectedZone">
          <div>折算完成量</div>
          <div class="calc-value">{{ fmtMoney(calcQuantity) }} ㎡</div>
          <div class="muted">提交后区域累计完成 {{ fmtMoney(Number(selectedZone.completed_quantity) + Number(calcQuantity || 0)) }} / {{ fmtMoney(selectedZone.total_quantity) }} ㎡</div>
        </div>

        <el-form-item label="施工班组" required>
          <el-select v-model="form.team_id" placeholder="请选择班组" style="width:100%">
            <el-option v-for="t in teams" :key="t.id" :label="`${t.name}（${t.leader_name || '无组长'}）`" :value="t.id" />
          </el-select>
        </el-form-item>

        <el-form-item label="提报日期" required>
          <el-date-picker v-model="form.record_date" type="date" value-format="YYYY-MM-DD" style="width:100%" size="large" />
        </el-form-item>

        <el-form-item label="备注">
          <el-input v-model="form.note" type="textarea" :rows="2" placeholder="施工说明（选填）" />
        </el-form-item>

        <el-form-item label="现场照片（选填，自动压缩）">
          <input ref="fileInput" type="file" accept="image/*" capture="environment" multiple @change="onFiles" style="width:100%" />
          <div v-if="files.length" class="file-list">
            <div v-for="(f, i) in files" :key="i" class="file-item">
              <span>{{ f.name }}（{{ (f.size / 1024).toFixed(0) }} KB）</span>
              <el-button text type="danger" size="small" @click="files.splice(i, 1)">移除</el-button>
            </div>
          </div>
        </el-form-item>

        <el-button type="primary" size="large" class="submit-btn" :loading="submitting" @click="submit">
          提交进度提报{{ calcQuantity > 0 ? `（${fmtMoney(calcQuantity)} ㎡）` : '' }}
        </el-button>
        <el-button v-if="form.project_id" size="large" class="submit-btn" style="margin-left:0;margin-top:10px" @click="$router.push(`/projects/${form.project_id}`)">查看项目详情</el-button>
      </el-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { ArrowLeft } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';

const route = useRoute();
const router = useRouter();
const loading = ref(false);
const submitting = ref(false);
const projects = ref<any[]>([]);
const zones = ref<any[]>([]);
const teams = ref<any[]>([]);
const files = ref<File[]>([]);
const fileInput = ref<HTMLInputElement | null>(null);

const form = reactive<any>({
  project_id: route.query.project_id ? Number(route.query.project_id) : undefined,
  zone_id: undefined,
  mode: 'area',
  completed_quantity: 0,
  percent: 0,
  team_id: undefined,
  record_date: new Date().toISOString().slice(0, 10),
  note: '',
});

const selectedZone = computed(() => zones.value.find((z) => z.id === form.zone_id));
const remaining = computed(() => {
  if (!selectedZone.value) return 0;
  return Math.max(0, Number(selectedZone.value.total_quantity) - Number(selectedZone.value.completed_quantity));
});
const calcQuantity = computed(() => {
  if (!selectedZone.value) return 0;
  if (form.mode === 'area') return Number(form.completed_quantity || 0);
  return Number(selectedZone.value.total_quantity) * Number(form.percent || 0) / 100;
});

function setPercent(p: number) {
  form.completed_quantity = Math.round(Number(selectedZone.value?.total_quantity || 0) * p / 100 * 100) / 100;
}

async function onProjectChange() {
  form.zone_id = undefined;
  form.team_id = undefined;
  zones.value = [];
  if (!form.project_id) return;
  loading.value = true;
  try {
    const res = await api.get(`/projects/${form.project_id}/structure`);
    const list: any[] = [];
    for (const b of res.data.buildings || []) {
      for (const f of b.floors || []) {
        for (const z of f.zones || []) {
          list.push({ ...z, building_name: b.name, floor_name: f.name });
        }
      }
    }
    zones.value = list;
  } finally {
    loading.value = false;
  }
}

function onFiles(e: Event) {
  const input = e.target as HTMLInputElement;
  const list = Array.from(input.files || []);
  for (const f of list) {
    if (!f.type.startsWith('image/')) {
      ElMessage.warning(`${f.name} 不是图片，已跳过`);
      continue;
    }
    if (f.size > 30 * 1024 * 1024) {
      ElMessage.warning(`${f.name} 超过 30MB，已跳过`);
      continue;
    }
    files.value.push(f);
  }
  input.value = '';
}

async function submit() {
  if (!form.project_id) return ElMessage.warning('请选择项目');
  if (!form.zone_id) return ElMessage.warning('请选择施工区域');
  if (!form.team_id) return ElMessage.warning('请选择施工班组');
  if (Number(calcQuantity.value) <= 0) return ElMessage.warning('完成量必须大于0');
  submitting.value = true;
  try {
    const payload: any = {
      zone_id: form.zone_id, team_id: form.team_id, record_date: form.record_date, note: form.note,
    };
    if (form.mode === 'area') payload.completed_quantity = Number(calcQuantity.value);
    else payload.completed_percentage = Number(form.percent);
    const res = await api.post('/progress-records', payload);
    let uploaded = 0;
    for (const f of files.value) {
      try {
        const fd = new FormData();
        fd.append('project_id', String(form.project_id));
        fd.append('zone_id', String(form.zone_id));
        fd.append('doc_type', 'photo');
        fd.append('file', f);
        await api.post('/documents', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        uploaded++;
      } catch (e) {
        // 单张照片失败不阻断已提交进度
      }
    }
    ElMessage.success(`提报成功：完成 ${fmtMoney(res.data.completed_quantity)} ㎡（${res.data.completed_percentage}%）${uploaded ? `，已上传 ${uploaded} 张照片` : ''}`);
    if (res.data.warning) ElMessage.warning(res.data.warning);
    form.zone_id = undefined;
    form.completed_quantity = 0;
    form.percent = 0;
    form.note = '';
    files.value = [];
    await onProjectChange();
  } finally {
    submitting.value = false;
  }
}

onMounted(async () => {
  loading.value = true;
  try {
    const [p, t] = await Promise.all([
      api.get('/projects', { params: { pageSize: 200 } }),
      api.get('/teams', { params: { pageSize: 200 } }),
    ]);
    projects.value = p.data.items;
    teams.value = t.data.items;
    if (form.project_id) await onProjectChange();
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.progress-page { max-width: 640px; }
.zone-info { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; font-size: 13px; color: #4b5563; background: #f8fafc; padding: 8px 10px; border-radius: 8px; width: 100%; }
.quick-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.quick-btns .el-button + .el-button { margin-left: 0; }
.calc-preview { background: linear-gradient(135deg, #eff6ff, #dbeafe); border-radius: 12px; padding: 14px 16px; margin: 4px 0 16px; text-align: center; }
.calc-preview .calc-value { font-size: 28px; font-weight: 800; color: #1d4ed8; margin: 4px 0; font-variant-numeric: tabular-nums; }
.submit-btn { width: 100%; height: 52px; font-size: 17px; font-weight: 700; }
.file-list { margin-top: 6px; width: 100%; }
.file-item { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #4b5563; padding: 3px 0; }
:deep(.el-form-item) { margin-bottom: 16px; }
</style>
