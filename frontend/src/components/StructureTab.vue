<template>
  <div v-loading="loading">
    <div class="action-row" style="margin-bottom:12px">
      <el-button v-if="canManageStructure()" type="primary" :icon="Plus" @click="openBuilding()">新增楼栋</el-button>
      <el-button type="success" :icon="EditPen" @click="$router.push({ path: '/progress/new', query: { project_id: projectId } })">进度提报</el-button>
      <span class="muted">结构：楼栋 → 楼层 → 区域；区域全部工序完成才算完成</span>
    </div>

    <el-empty v-if="!buildings.length && !loading" description="尚未建立楼栋/楼层/区域" />
    <div v-for="b in buildings" :key="b.id" class="card" style="margin-bottom:14px">
      <div class="card-title">
        <span style="font-size:16px">🏢 {{ b.name }}</span>
        <span class="action-row" v-if="canManageStructure()">
          <el-button size="small" type="primary" plain :icon="Plus" @click="openFloor(b.id)">新增楼层</el-button>
          <el-button size="small" @click="openBuilding(b)">编辑</el-button>
          <el-button size="small" type="danger" plain @click="removeBuilding(b)">删除</el-button>
        </span>
      </div>
      <el-empty v-if="!b.floors.length" description="该楼栋暂无楼层" :image-size="60" />
      <div v-for="f in b.floors" :key="f.id" style="margin-bottom:14px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 0;padding:6px 10px;background:#f8fafc;border-radius:8px">
          <strong>{{ f.name }}</strong>
          <span class="action-row" v-if="canManageStructure()">
            <el-button size="small" type="primary" link :icon="Plus" @click="openZone(f.id)">新增区域</el-button>
            <el-button size="small" link @click="openFloor(b.id, f)">编辑</el-button>
            <el-button size="small" link type="danger" @click="removeFloor(f)">删除</el-button>
          </span>
        </div>
        <div class="table-wrap" v-if="f.zones.length">
          <el-table :data="f.zones" size="small" border>
            <el-table-column prop="name" label="区域" min-width="130" />
            <el-table-column prop="work_type" label="工种" width="110" />
            <el-table-column prop="team_name" label="默认班组" width="105"><template #default="{ row }">{{ row.team_name || '-' }}</template></el-table-column>
            <el-table-column label="图纸总量(㎡)" width="115" align="right"><template #default="{ row }">{{ fmtMoney(row.total_quantity) }}</template></el-table-column>
            <el-table-column label="累计完成(㎡)" width="115" align="right"><template #default="{ row }">{{ fmtMoney(row.completed_quantity) }}</template></el-table-column>
            <el-table-column label="完成率" width="150"><template #default="{ row }"><el-progress :percentage="Math.min(100, Number(row.completion_pct))" :stroke-width="7" /></template></el-table-column>
            <el-table-column label="操作" width="225" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="openHistory(row)">记录</el-button>
                <el-button v-if="canManageStructure()" link type="warning" size="small" @click="openQty(row)">改量</el-button>
                <el-button v-if="canManageStructure()" link type="primary" size="small" @click="openZone(f.id, row)">编辑</el-button>
                <el-button v-if="canManageStructure()" link type="danger" size="small" @click="removeZone(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
        <div v-else class="muted" style="padding:6px 10px">暂无区域</div>
      </div>
    </div>

    <!-- 楼栋 -->
    <el-dialog v-model="buildingDialog.visible" :title="buildingDialog.id ? '编辑楼栋' : '新增楼栋'" width="420px" append-to-body>
      <el-form label-width="80px">
        <el-form-item label="楼栋名称" required><el-input v-model="buildingDialog.name" placeholder="如 1号楼" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="buildingDialog.visible = false">取消</el-button><el-button type="primary" @click="saveBuilding">保存</el-button></template>
    </el-dialog>

    <!-- 楼层 -->
    <el-dialog v-model="floorDialog.visible" :title="floorDialog.id ? '编辑楼层' : '新增楼层'" width="420px" append-to-body>
      <el-form label-width="80px">
        <el-form-item label="楼层名称" required><el-input v-model="floorDialog.name" placeholder="如 1层" /></el-form-item>
        <el-form-item label="排序"><el-input-number v-model="floorDialog.sort" :min="0" style="width:100%" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="floorDialog.visible = false">取消</el-button><el-button type="primary" @click="saveFloor">保存</el-button></template>
    </el-dialog>

    <!-- 区域 -->
    <el-dialog v-model="zoneDialog.visible" :title="zoneDialog.id ? '编辑区域' : '新增区域'" width="480px" append-to-body>
      <el-form label-width="95px">
        <el-form-item label="区域名称" required><el-input v-model="zoneDialog.name" placeholder="如 1层地面" /></el-form-item>
        <el-form-item label="工种" required>
          <el-select v-model="zoneDialog.work_type" style="width:100%" filterable allow-create>
            <el-option v-for="w in workTypes" :key="w" :label="w" :value="w" />
          </el-select>
        </el-form-item>
        <el-form-item label="图纸总量(㎡)" required v-if="!zoneDialog.id">
          <el-input-number v-model="zoneDialog.total_quantity" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="默认班组">
          <el-select v-model="zoneDialog.team_id" clearable style="width:100%">
            <el-option v-for="t in teams" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <div class="muted" v-if="zoneDialog.id">修改图纸总量请使用列表中的「改量」并填写原因。</div>
      </el-form>
      <template #footer><el-button @click="zoneDialog.visible = false">取消</el-button><el-button type="primary" @click="saveZone">保存</el-button></template>
    </el-dialog>

    <!-- 改量 -->
    <el-dialog v-model="qtyDialog.visible" title="修改图纸总量" width="440px" append-to-body>
      <el-form label-width="100px">
        <el-form-item label="区域"><strong>{{ qtyDialog.zone?.name }}</strong></el-form-item>
        <el-form-item label="原总量(㎡)">{{ fmtMoney(qtyDialog.old) }}</el-form-item>
        <el-form-item label="新总量(㎡)" required><el-input-number v-model="qtyDialog.total_quantity" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="修改原因" required><el-input v-model="qtyDialog.reason" type="textarea" :rows="3" placeholder="必填，将记入修改日志" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="qtyDialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="saveQty">确认修改</el-button></template>
    </el-dialog>

    <!-- 进度/改量记录 -->
    <el-drawer v-model="history.visible" :title="`区域记录 · ${history.zone?.name || ''}`" size="560px" append-to-body>
      <div v-loading="history.loading">
        <div class="card-title">进度提报记录</div>
        <el-table :data="history.records" size="small" border empty-text="暂无进度记录">
          <el-table-column prop="record_date" label="日期" width="105"><template #default="{ row }">{{ String(row.record_date).slice(0, 10) }}</template></el-table-column>
          <el-table-column prop="team_name" label="班组" width="85" />
          <el-table-column label="完成量(㎡)" width="105" align="right"><template #default="{ row }">{{ fmtMoney(row.completed_quantity) }}</template></el-table-column>
          <el-table-column prop="reporter_name" label="提报人" width="85" />
          <el-table-column prop="note" label="备注" show-overflow-tooltip />
        </el-table>
        <div class="card-title" style="margin-top:20px">图纸总量修改记录</div>
        <el-table :data="history.changes" size="small" border empty-text="暂无改量记录">
          <el-table-column prop="created_at" label="时间" width="150"><template #default="{ row }">{{ String(row.created_at).slice(0, 16).replace('T', ' ') }}</template></el-table-column>
          <el-table-column label="原值 → 新值" width="160"><template #default="{ row }">{{ fmtMoney(row.old_quantity) }} → {{ fmtMoney(row.new_quantity) }}</template></el-table-column>
          <el-table-column prop="reason" label="原因" min-width="140" />
          <el-table-column prop="created_by_name" label="修改人" width="85" />
        </el-table>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, EditPen } from '@element-plus/icons-vue';
import api, { fmtMoney } from '../api/http';
import { canManageStructure } from '../stores/auth';

const props = defineProps<{ projectId: number | string; contractItems?: any[] }>();

const loading = ref(false);
const saving = ref(false);
const buildings = ref<any[]>([]);
const teams = ref<any[]>([]);
const workTypes = computed(() => {
  const list = (props.contractItems || []).map((i: any) => i.work_type).filter(Boolean);
  return list.length ? list : ['混凝土地面', '内墙抹灰'];
});

const buildingDialog = reactive<any>({ visible: false, id: null, name: '' });
const floorDialog = reactive<any>({ visible: false, id: null, building_id: null, name: '', sort: 0 });
const zoneDialog = reactive<any>({ visible: false, id: null, floor_id: null, name: '', work_type: '', total_quantity: 0, team_id: null });
const qtyDialog = reactive<any>({ visible: false, zone: null, old: 0, total_quantity: 0, reason: '' });
const history = reactive<any>({ visible: false, loading: false, zone: null, records: [], changes: [] });

async function load() {
  loading.value = true;
  try {
    const res = await api.get(`/projects/${props.projectId}/structure`);
    buildings.value = res.data.buildings;
  } finally {
    loading.value = false;
  }
}

function openBuilding(b?: any) {
  buildingDialog.id = b?.id || null;
  buildingDialog.name = b?.name || '';
  buildingDialog.visible = true;
}
async function saveBuilding() {
  if (!buildingDialog.name.trim()) return ElMessage.warning('请填写楼栋名称');
  if (buildingDialog.id) await api.put(`/projects/${props.projectId}/buildings/${buildingDialog.id}`, { name: buildingDialog.name });
  else await api.post(`/projects/${props.projectId}/buildings`, { name: buildingDialog.name });
  buildingDialog.visible = false;
  ElMessage.success('已保存');
  load();
}
async function removeBuilding(b: any) {
  await ElMessageBox.confirm(`删除楼栋「${b.name}」将软删除其下楼层与区域，确认？`, '删除确认', { type: 'warning' });
  await api.delete(`/projects/${props.projectId}/buildings/${b.id}`);
  ElMessage.success('已删除');
  load();
}

function openFloor(buildingId: number, f?: any) {
  floorDialog.id = f?.id || null;
  floorDialog.building_id = buildingId;
  floorDialog.name = f?.name || '';
  floorDialog.sort = f?.sort ?? 0;
  floorDialog.visible = true;
}
async function saveFloor() {
  if (!floorDialog.name.trim()) return ElMessage.warning('请填写楼层名称');
  if (floorDialog.id) await api.put(`/projects/${props.projectId}/floors/${floorDialog.id}`, { name: floorDialog.name, sort: floorDialog.sort });
  else await api.post(`/projects/${props.projectId}/floors`, { building_id: floorDialog.building_id, name: floorDialog.name, sort: floorDialog.sort });
  floorDialog.visible = false;
  ElMessage.success('已保存');
  load();
}
async function removeFloor(f: any) {
  await ElMessageBox.confirm(`删除楼层「${f.name}」将软删除其下区域，确认？`, '删除确认', { type: 'warning' });
  await api.delete(`/projects/${props.projectId}/floors/${f.id}`);
  ElMessage.success('已删除');
  load();
}

function openZone(floorId: number, z?: any) {
  zoneDialog.id = z?.id || null;
  zoneDialog.floor_id = floorId;
  zoneDialog.name = z?.name || '';
  zoneDialog.work_type = z?.work_type || workTypes.value[0] || '';
  zoneDialog.total_quantity = z ? Number(z.total_quantity) : 0;
  zoneDialog.team_id = z?.team_id || null;
  zoneDialog.visible = true;
}
async function saveZone() {
  if (!zoneDialog.name.trim() || !zoneDialog.work_type) return ElMessage.warning('请填写区域名称和工种');
  if (zoneDialog.id) {
    await api.put(`/projects/${props.projectId}/zones/${zoneDialog.id}`, { name: zoneDialog.name, work_type: zoneDialog.work_type, team_id: zoneDialog.team_id });
  } else {
    await api.post(`/projects/${props.projectId}/zones`, {
      floor_id: zoneDialog.floor_id, name: zoneDialog.name, work_type: zoneDialog.work_type,
      total_quantity: zoneDialog.total_quantity, team_id: zoneDialog.team_id,
    });
  }
  zoneDialog.visible = false;
  ElMessage.success('已保存');
  load();
}
async function removeZone(z: any) {
  await ElMessageBox.confirm(`确认删除区域「${z.name}」？`, '删除确认', { type: 'warning' });
  await api.delete(`/projects/${props.projectId}/zones/${z.id}`);
  ElMessage.success('已删除');
  load();
}

function openQty(z: any) {
  qtyDialog.zone = z;
  qtyDialog.old = Number(z.total_quantity);
  qtyDialog.total_quantity = Number(z.total_quantity);
  qtyDialog.reason = '';
  qtyDialog.visible = true;
}
async function saveQty() {
  if (!qtyDialog.reason.trim()) return ElMessage.warning('修改图纸总量必须填写原因');
  saving.value = true;
  try {
    await api.put(`/zones/${qtyDialog.zone.id}/quantity`, { total_quantity: qtyDialog.total_quantity, reason: qtyDialog.reason });
    ElMessage.success('图纸总量已修改并记录日志');
    qtyDialog.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function openHistory(z: any) {
  history.zone = z;
  history.visible = true;
  history.loading = true;
  try {
    const [p, q] = await Promise.all([
      api.get(`/zones/${z.id}/progress`, { params: { pageSize: 100 } }),
      api.get(`/zones/${z.id}/quantity-changes`),
    ]);
    history.records = p.data.items;
    history.changes = q.data.items;
  } finally {
    history.loading = false;
  }
}

onMounted(async () => {
  await load();
  const t = await api.get('/teams', { params: { pageSize: 200 } });
  teams.value = t.data.items;
});
</script>
