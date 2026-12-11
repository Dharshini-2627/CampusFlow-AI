import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Brain,
  Briefcase,
  CheckSquare,
  ChevronRight,
  Cpu,
  FileSearch,
  LayoutDashboard,
  Menu,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PageId } from '../types';
import { getUser, setUser } from '../api/client';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'workspace', label: 'Agent & Documents', icon: Cpu },
  { id: 'tracker', label: 'Application Tracker', icon: Briefcase },
  { id: 'tasks', label: 'Task Manager', icon: CheckSquare },
  { id: 'workflows', label: 'Workflow Manager', icon: Activity },
  { id: 'approvals', label: 'Approval Center', icon: ShieldCheck },
  { id: 'memory', label: 'Profile & Memory', icon: Brain },
  { id: 'audit', label: 'Audit Center', icon: FileSearch },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function Layout({
  activePage,
  onNavigate,
  pendingApprovals,
  onRefresh,
  onUserChange,
  children,
}: {
  activePage: PageId;
  onNavigate: (p: PageId) => void;
  pendingApprovals: number;
  onRefresh: () => void;
  onUserChange: () => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userVal, setUserVal] = useState(getUser());

  const currentLabel = NAV_ITEMS.find((n) => n.id === activePage)?.label || 'Dashboard';

  const handleSwitch = () => {
    const next = setUser(userVal);
    setUserVal(next);
    onUserChange();
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-gradient-to-b from-slate-950 via-slate-900 to-[#111c3a] text-slate-200 flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white font-extrabold text-sm shadow-lg shadow-blue-500/25">
              CF
            </div>
            <div>
              <div className="text-sm font-bold text-white tracking-tight">CampusFlow AI</div>
              <div className="text-[11px] text-slate-400">Track 1 • Autopilot</div>
            </div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-r from-blue-600/30 to-violet-600/30 text-white border border-indigo-400/35 shadow-sm'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 text-blue-400" />
                  {item.label}
                </span>
                {item.id === 'approvals' && pendingApprovals > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-bold">
                    {pendingApprovals}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs text-slate-400">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5" />
            SafetyCheckpoint Active
          </div>
          <div className="mt-2 text-[11px] text-slate-400">7-Stage Loop • Local Outbox Gate</div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700">
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>CampusFlow</span>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-sm font-bold text-slate-900">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs">
              <span className="text-slate-500">User:</span>
              <input
                value={userVal}
                onChange={(e) => setUserVal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSwitch()}
                aria-label="User ID"
                className="w-20 bg-transparent font-semibold text-slate-900 outline-none"
              />
              <button onClick={handleSwitch} className="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold">
                Switch
              </button>
            </div>
            <button
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
