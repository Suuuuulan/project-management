<template>
  <div>
    <div class="action-row" style="margin-bottom:12px">
      <el-select v-model="filters.doc_type" placeholder="全部类型" clearable style="width:140px" @change="load">
        <el-option v-for="(label, key) in DOC_TYPE_LABELS" :key="key" :label="label" :value="key" />
      </el-select>
      <el-input v-model="filters.keyword" placeholder="搜索文件名" clearable style="width:180px" @keyup.enter="load" />
      <el-checkbox v-model="filters.trash" label="回收站" @change="onTrashChange" />
      <el-button :icon="Search" @click="load">查询</el-button>
      <div style="flex:1"></div>
      <el-button type="primary" :icon="Upload" @click="openUpload">上传文档</el-button>
    </div>

    <div class="table-wrap">
      <el-table :data="items" v-loading="loading" stripe style="min-width: 780px">
        <el-table-column label="类型" width="95">
          <template #default="{ row }"><el-tag size="small" :type="docTagType(row.doc_type)">{{ DOC_TYPE_LABELS[row.doc_type] || row.doc_type }}</el-tag></template>
        </el-table-column>
        <el-table-column label="文件名" min-width="230">
          <template #default="{ row }">
            <a :href="docUrl(row.id, true)" target="_blank" style="color:#2563eb;font-weight:500">{{ row.file_name }}</a>
            <div class="muted">{{ row.claim_period ? `提报单：${row.claim_period}` : '' }} {{ row.zone_name ? `区域：${row.zone_name}` : '' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="大小" width="95"><template #default="{ row }">{{ (Number(row.file_size) / 1024).toFixed(1) }} KB</template></el-table-column>
        <el-table-column prop="mime_type" label="类型" min-width="120" show-overflow-tooltip />
        <el-table-column prop="uploaded_by_name" label="上传人" width="100" />
        <el-table-column label="上传时间" width="160"><template #default="{ row }">{{ String(row.created_at).slice(0, 16).replace('T', ' ') }}</template></el-table-column>
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <template v-if="!filters.trash">
              <el-button link type="primary" @click="preview(row)">预览</el-button>
              <a :href="docUrl(row.id, false)" style="margin:0 8px;color:#2563eb;font-size:13px">下载</a>
              <el-button link type="danger" @click="remove(row)">删除</el-button>
            </template>
            <template v-else>
              <el-button v-if="hasRole('boss','manager')" link type="primary" @click="restore(row)">恢复</el-button>
              <a :href="docUrl(row.id, false)" style="margin-left:8px;color:#2563eb;font-size:13px">下载</a>
            </template>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <div style="display:flex;justify-content:flex-end;margin-top:12px">
      <el-pagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="total, prev, pager, next" @current-change="load" />
    </div>

    <el-dialog v-model="uploadVisible" title="上传文档" width="460px" append-to-body>
      <el-form label-width="90px">
        <el-form-item label="文档类型">
          <el-select v-model="uploadForm.doc_type" style="width:100%">
            <el-option v-for="(label, key) in DOC_TYPE_LABELS" :key="key" :label="label" :value="key" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联提报单" v-if="claims && claims.length">
          <el-select v-model="uploadForm.claim_id" clearable placeholder="不关联" style="width:100%">
            <el-option v-for="c in claims" :key="c.id" :label="`${c.period_label}（${CLAIM_STATUS_LABELS[c.status]}）`" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="选择文件" required>
          <input ref="fileInput" type="file" @change="onFileChange" style="max-width:100%" />
          <div class="muted" style="margin-top:4px">图片将自动压缩：长边≤1920px，JPEG 质量 80</div>
          <div v-if="uploadForm.file" class="muted">已选择：{{ uploadForm.file.name }}</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="uploadVisible = false">取消</el-button>
        <el-button type="primary" :loading="uploading" @click="doUpload">上传</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Search, Upload } from '@element-plus/icons-vue';
import api, { docUrl, DOC_TYPE_LABELS, CLAIM_STATUS_LABELS } from '../api/http';
import { hasRole } from '../stores/auth';

const props = defineProps<{ projectId: number | string; claims?: any[] }>();

const loading = ref(false);
const items = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(10);
const filters = reactive<any>({ doc_type: undefined, keyword: '', trash: false });
const uploadVisible = ref(false);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const uploadForm = reactive<any>({ doc_type: 'contract', claim_id: undefined, file: null as File | null });

function docTagType(t: string) {
  const map: Record<string, string> = { contract: 'primary', invoice: 'success', approval: 'warning', photo: 'info' };
  return map[t] || '';
}

async function load() {
  if (!props.projectId) return;
  loading.value = true;
  try {
    const res = await api.get(`/projects/${props.projectId}/documents`, {
      params: {
        page: page.value, pageSize: pageSize.value, doc_type: filters.doc_type || undefined,
        keyword: filters.keyword || undefined, include_deleted: filters.trash ? 1 : undefined,
      },
    });
    items.value = res.data.items;
    total.value = res.data.total;
  } finally {
    loading.value = false;
  }
}

function onTrashChange() {
  page.value = 1;
  load();
}

function openUpload() {
  uploadForm.doc_type = 'contract';
  uploadForm.claim_id = undefined;
  uploadForm.file = null;
  if (fileInput.value) fileInput.value.value = '';
  uploadVisible.value = true;
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  uploadForm.file = input.files?.[0] || null;
}

async function doUpload() {
  if (!uploadForm.file) return ElMessage.warning('请选择文件');
  uploading.value = true;
  try {
    const fd = new FormData();
    fd.append('project_id', String(props.projectId));
    fd.append('doc_type', uploadForm.doc_type);
    if (uploadForm.claim_id) fd.append('claim_id', String(uploadForm.claim_id));
    fd.append('file', uploadForm.file);
    await api.post('/documents', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    ElMessage.success('上传成功');
    uploadVisible.value = false;
    filters.trash = false;
    load();
  } finally {
    uploading.value = false;
  }
}

function preview(row: any) {
  window.open(docUrl(row.id, true), '_blank');
}

async function remove(row: any) {
  await ElMessageBox.confirm(`确认删除文档「${row.file_name}」？（软删除，可在回收站恢复）`, '删除确认', { type: 'warning' });
  await api.delete(`/documents/${row.id}`);
  ElMessage.success('已移入回收站');
  load();
}

async function restore(row: any) {
  await api.post(`/documents/${row.id}/restore`);
  ElMessage.success('已恢复');
  load();
}

watch(() => props.projectId, () => { page.value = 1; load(); });
onMounted(load);
</script>
