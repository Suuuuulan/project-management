<template>
  <div class="app-shell">
    <aside class="app-aside no-print">
      <div class="brand">
        <div class="brand-logo">劳</div>
        <div>
          <div class="brand-title">劳务工程 ERP</div>
          <div class="brand-sub">项目管理平台</div>
        </div>
      </div>
      <el-menu :default-active="activeMenu" router class="side-menu" background-color="#101828" text-color="#cbd5e1" active-text-color="#ffffff">
        <el-menu-item v-for="item in menus" :key="item.path" :index="item.path">
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </el-menu-item>
      </el-menu>
      <div class="aside-foot">v1.0 · 第一期核心链路</div>
    </aside>

    <el-drawer v-model="drawer" direction="ltr" size="240px" :with-header="false" class="no-print">
      <div class="drawer-inner">
        <div class="brand" style="padding: 12px 8px">
          <div class="brand-logo">劳</div>
          <div class="brand-title" style="color:#111827">劳务工程 ERP</div>
        </div>
        <el-menu :default-active="activeMenu" router class="side-menu drawer-menu" @select="drawer = false">
          <el-menu-item v-for="item in menus" :key="item.path" :index="item.path">
            <el-icon><component :is="item.icon" /></el-icon>
            <span>{{ item.label }}</span>
          </el-menu-item>
        </el-menu>
      </div>
    </el-drawer>

    <div class="app-body">
      <header class="app-header no-print">
        <div class="header-left">
          <el-button class="menu-toggle" text @click="drawer = true"><el-icon size="22"><Menu /></el-icon></el-button>
          <span class="header-title">{{ route.meta.title || '工作台' }}</span>
        </div>
        <div class="header-right">
          <el-tag effect="plain" round class="hide-mobile">{{ roleLabel }}</el-tag>
          <el-dropdown @command="onCommand">
            <span class="user-chip">
              <el-icon><UserFilled /></el-icon>
              <span>{{ authState.user?.real_name || authState.user?.username }}</span>
              <el-icon><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="password">修改密码</el-dropdown-item>
                <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>
      <main class="app-main">
        <router-view />
      </main>
    </div>

    <el-dialog v-model="pwdVisible" title="修改密码" width="420px" append-to-body>
      <el-form label-width="90px">
        <el-form-item label="原密码"><el-input v-model="pwd.old_password" type="password" show-password /></el-form-item>
        <el-form-item label="新密码"><el-input v-model="pwd.new_password" type="password" show-password /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="pwdVisible = false">取消</el-button>
        <el-button type="primary" :loading="pwdLoading" @click="changePassword">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import { authState, logout, hasRole, canProfit } from '../stores/auth';
import api, { ROLE_LABELS } from '../api/http';

const route = useRoute();
const drawer = ref(false);
const pwdVisible = ref(false);
const pwdLoading = ref(false);
const pwd = reactive({ old_password: '', new_password: '' });

const roleLabel = computed(() => ROLE_LABELS[authState.user?.role] || authState.user?.role || '');
const activeMenu = computed(() => {
  const p = route.path;
  if (p.startsWith('/projects')) return '/projects';
  if (p.startsWith('/claims')) return '/projects';
  if (p.startsWith('/workers')) return '/teams';
  return p;
});

const allMenus = [
  { path: '/dashboard', label: '工作台', icon: 'Odometer' },
  { path: '/projects', label: '项目列表', icon: 'OfficeBuilding' },
  { path: '/progress/new', label: '进度提报', icon: 'EditPen' },
  { path: '/teams', label: '班组与工人', icon: 'User' },
  { path: '/settlement', label: '结算与工资', icon: 'Money', roles: ['boss', 'manager'] },
  { path: '/documents', label: '文档库', icon: 'FolderOpened' },
  { path: '/reports', label: '利润报表', icon: 'DataAnalysis', profit: true },
  { path: '/companies', label: '公司管理', icon: 'Collection', roles: ['boss', 'manager'] },
  { path: '/users', label: '用户管理', icon: 'Setting', roles: ['boss'] },
  { path: '/audit-logs', label: '操作日志', icon: 'Tickets', roles: ['boss', 'manager'] },
];

const menus = computed(() => allMenus.filter((m) => {
  if (m.roles && !hasRole(...m.roles)) return false;
  if (m.profit && !canProfit()) return false;
  return true;
}));

function onCommand(cmd: string) {
  if (cmd === 'logout') logout();
  if (cmd === 'password') {
    pwd.old_password = '';
    pwd.new_password = '';
    pwdVisible.value = true;
  }
}

async function changePassword() {
  if (!pwd.old_password || !pwd.new_password) return ElMessage.warning('请填写完整');
  pwdLoading.value = true;
  try {
    await api.post('/auth/change-password', pwd);
    ElMessage.success('密码已修改');
    pwdVisible.value = false;
  } finally {
    pwdLoading.value = false;
  }
}
</script>

<style scoped>
.app-shell { display: flex; min-height: 100vh; }
.app-aside { width: 220px; flex-shrink: 0; background: #101828; color: #fff; display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; }
.brand { display: flex; align-items: center; gap: 10px; padding: 18px 16px; }
.brand-logo { width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(135deg, #3b82f6, #1d4ed8); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 18px; }
.brand-title { font-weight: 700; font-size: 15px; }
.brand-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }
.side-menu { border-right: none; flex: 1; overflow-y: auto; }
.side-menu :deep(.el-menu-item) { height: 44px; margin: 4px 8px; border-radius: 8px; }
.side-menu :deep(.el-menu-item.is-active) { background: #2563eb !important; }
.aside-foot { padding: 12px 16px; font-size: 11px; color: #64748b; }
.app-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.app-header { height: 56px; background: #fff; border-bottom: 1px solid #e5e7eb; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; position: sticky; top: 0; z-index: 20; }
.header-left { display: flex; align-items: center; gap: 8px; }
.header-title { font-weight: 600; font-size: 16px; }
.header-right { display: flex; align-items: center; gap: 12px; }
.user-chip { display: flex; align-items: center; gap: 6px; cursor: pointer; color: #374151; font-size: 14px; outline: none; }
.app-main { flex: 1; min-width: 0; }
.menu-toggle { display: none; }
.drawer-inner { padding: 8px; }
.drawer-menu { border-right: none; }
@media (max-width: 900px) {
  .app-aside { display: none; }
  .menu-toggle { display: inline-flex; }
}
</style>
