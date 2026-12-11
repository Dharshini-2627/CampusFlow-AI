import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api/client';
import { Layout } from './components/Layout';
import { ToastHost, ToastItem } from './components/UI';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { AuditPage } from './pages/AuditPage';
import { DashboardPage } from './pages/DashboardPage';
import { MemoryPage } from './pages/MemoryPage';
import { TasksPage } from './pages/TasksPage';
import { TrackerPage } from './pages/TrackerPage';
import { WorkflowsPage } from './pages/WorkflowsPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { DashboardResponse, PageId } from './types';

export function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const [activeWfId, setActiveWfId] = useState<string | null>(() => localStorage.getItem('cf_active_wf'));
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await api<DashboardResponse>('dashboard');
      setDashboard(data);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const timer = setInterval(loadDashboard, 5000);
    return () => clearInterval(timer);
  }, [loadDashboard]);

  const selectWf = (id: string) => {
    setActiveWfId(id);
    localStorage.setItem('cf_active_wf', id);
  };

  return (
    <>
      <Layout
        activePage={page}
        onNavigate={setPage}
        pendingApprovals={dashboard?.stats.pending_approvals || 0}
        onRefresh={loadDashboard}
        onUserChange={() => {
          pushToast('Switched user workspace', 'success');
          loadDashboard();
        }}
      >
        {page === 'dashboard' && <DashboardPage data={dashboard} onNavigate={setPage} />}
        {page === 'workspace' && <WorkspacePage activeWfId={activeWfId} onSelectWf={selectWf} onToast={pushToast} />}
        {page === 'tracker' && <TrackerPage onToast={pushToast} />}
        {page === 'tasks' && <TasksPage onToast={pushToast} />}
        {page === 'workflows' && (
          <WorkflowsPage
            onInspect={(id) => {
              selectWf(id);
              setPage('workspace');
            }}
            onToast={pushToast}
          />
        )}
        {page === 'approvals' && <ApprovalsPage onToast={pushToast} />}
        {page === 'memory' && <MemoryPage activeWfId={activeWfId} onToast={pushToast} />}
        {page === 'audit' && <AuditPage />}
        {page === 'analytics' && <AnalyticsPage />}
      </Layout>
      <ToastHost toasts={toasts} />
    </>
  );
}

export default App;
