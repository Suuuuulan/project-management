<template>
  <div class="login-page">
    <div class="login-card">
      <div class="login-brand">
        <div class="logo">劳</div>
        <div>
          <h1>劳务工程项目管理 ERP</h1>
          <p>混凝土地面 · 内墙抹灰 · 劳务分包全流程管理</p>
        </div>
      </div>
      <el-form :model="form" @submit.prevent="submit" label-position="top" size="large">
        <el-form-item label="用户名">
          <el-input v-model="form.username" placeholder="请输入用户名" autocomplete="username">
            <template #prefix><el-icon><User /></el-icon></template>
          </el-input>
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" type="password" show-password placeholder="请输入密码" autocomplete="current-password" @keyup.enter="submit">
            <template #prefix><el-icon><Lock /></el-icon></template>
          </el-input>
        </el-form-item>
        <el-button type="primary" size="large" style="width:100%;margin-top:8px" :loading="loading" @click="submit">登 录</el-button>
      </el-form>
      <div class="demo-box">
        <div class="demo-title">演示账号（点击快速填充）</div>
        <div class="demo-list">
          <el-button v-for="a in demoAccounts" :key="a.username" size="small" plain @click="fill(a)">
            {{ a.label }} {{ a.username }} / {{ a.password }}
          </el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { login } from '../stores/auth';

const router = useRouter();
const loading = ref(false);
const form = reactive({ username: '', password: '' });
const demoAccounts = [
  { label: '老板', username: 'boss', password: 'boss123' },
  { label: '管理', username: 'manager', password: 'manager123' },
  { label: '技术', username: 'tech', password: 'tech123' },
  { label: '项目经理', username: 'pm', password: 'pm123' },
];

function fill(a: any) {
  form.username = a.username;
  form.password = a.password;
}

async function submit() {
  if (!form.username || !form.password) return ElMessage.warning('请输入用户名和密码');
  loading.value = true;
  try {
    await login(form.username, form.password);
    router.push('/dashboard');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-page { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; background: radial-gradient(circle at 20% 20%, #1e3a8a 0%, #0f172a 55%, #020617 100%); }
.login-card { width: 100%; max-width: 430px; background: #fff; border-radius: 18px; padding: 30px 28px; box-shadow: 0 24px 60px rgba(0,0,0,.35); }
.login-brand { display: flex; gap: 12px; align-items: center; margin-bottom: 22px; }
.logo { width: 48px; height: 48px; border-radius: 14px; background: linear-gradient(135deg, #3b82f6, #1d4ed8); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700; flex-shrink: 0; }
.login-brand h1 { font-size: 19px; margin: 0; }
.login-brand p { margin: 4px 0 0; color: #6b7280; font-size: 12px; }
.demo-box { margin-top: 20px; padding-top: 16px; border-top: 1px dashed #e5e7eb; }
.demo-title { font-size: 12px; color: #6b7280; margin-bottom: 8px; }
.demo-list { display: flex; flex-wrap: wrap; gap: 6px; }
.demo-list .el-button + .el-button { margin-left: 0; }
</style>
