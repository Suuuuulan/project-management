<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">文档库</h2>
        <div class="muted">合同 / 协议 / 签证 / 图纸 / 核定单 / 发票 / 照片 · 支持预览、下载、回收站</div>
      </div>
      <el-select v-model="projectId" placeholder="选择项目" filterable style="width:280px">
        <el-option v-for="p in projects" :key="p.id" :label="`${p.name}（${p.company_name}）`" :value="p.id" />
      </el-select>
    </div>
    <div class="card">
      <DocumentsPanel v-if="projectId" :project-id="projectId" />
      <el-empty v-else description="请选择项目查看文档" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import api from '../api/http';
import DocumentsPanel from '../components/DocumentsPanel.vue';

const route = useRoute();
const projects = ref<any[]>([]);
const projectId = ref<number | undefined>(undefined);

onMounted(async () => {
  const res = await api.get('/projects', { params: { pageSize: 200 } });
  projects.value = res.data.items;
  if (route.query.project_id) projectId.value = Number(route.query.project_id);
  else if (projects.value.length) projectId.value = projects.value[0].id;
});
</script>
