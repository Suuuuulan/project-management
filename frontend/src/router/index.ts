import { createRouter, createWebHistory } from 'vue-router';
import { authState } from '../stores/auth';
import AppLayout from '../components/AppLayout.vue';

const routes = [
  { path: '/login', name: 'login', component: () => import('../views/Login.vue'), meta: { public: true, title: '登录' } },
  {
    path: '/',
    component: AppLayout,
    redirect: '/dashboard',
    children: [
      { path: 'dashboard', name: 'dashboard', component: () => import('../views/Dashboard.vue'), meta: { title: '工作台' } },
      { path: 'projects', name: 'projects', component: () => import('../views/ProjectList.vue'), meta: { title: '项目列表' } },
      { path: 'projects/new', name: 'project-new', component: () => import('../views/ProjectForm.vue'), meta: { title: '新建项目', roles: ['boss', 'manager'] } },
      { path: 'projects/:id/edit', name: 'project-edit', component: () => import('../views/ProjectForm.vue'), meta: { title: '编辑项目', roles: ['boss', 'manager', 'pm'] } },
      { path: 'projects/:id', name: 'project-detail', component: () => import('../views/ProjectDetail.vue'), meta: { title: '项目详情' } },
      { path: 'progress/new', name: 'progress-new', component: () => import('../views/ProgressNew.vue'), meta: { title: '进度提报' } },
      { path: 'claims/:id', name: 'claim-detail', component: () => import('../views/ClaimDetail.vue'), meta: { title: '提报单详情' } },
      { path: 'teams', name: 'teams', component: () => import('../views/Teams.vue'), meta: { title: '班组与工人' } },
      { path: 'workers/:id', name: 'worker-detail', component: () => import('../views/WorkerDetail.vue'), meta: { title: '工人详情' } },
      { path: 'settlement', name: 'settlement', component: () => import('../views/Settlement.vue'), meta: { title: '结算与工资', roles: ['boss', 'manager', 'pm'] } },
      { path: 'documents', name: 'documents', component: () => import('../views/Documents.vue'), meta: { title: '文档库' } },
      { path: 'companies', name: 'companies', component: () => import('../views/Companies.vue'), meta: { title: '公司管理', roles: ['boss', 'manager'] } },
      { path: 'users', name: 'users', component: () => import('../views/Users.vue'), meta: { title: '用户管理', roles: ['boss'] } },
      { path: 'audit-logs', name: 'audit-logs', component: () => import('../views/AuditLogs.vue'), meta: { title: '操作日志', roles: ['boss', 'manager'] } },
      { path: 'reports', name: 'reports', component: () => import('../views/Reports.vue'), meta: { title: '利润报表', roles: ['boss', 'manager'] } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

const router = createRouter({ history: createWebHistory(), routes });

router.beforeEach((to) => {
  document.title = `${to.meta.title || 'ERP'} - 劳务工程 ERP`;
  if (to.meta.public) {
    if (authState.token && to.path === '/login') return '/dashboard';
    return true;
  }
  if (!authState.token) return '/login';
  const roles = to.meta.roles as string[] | undefined;
  if (roles && (!authState.user || !roles.includes(authState.user.role))) {
    return '/dashboard';
  }
  return true;
});

export default router;
