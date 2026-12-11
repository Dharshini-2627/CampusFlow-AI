import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { App } from './App';

describe('CampusFlow AI Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/api/dashboard')) {
          return {
            ok: true,
            json: async () => ({
              stats: {
                notices: 2,
                total_documents: 2,
                processed_documents: 2,
                total_applications: 1,
                by_status: { completed: 1, waiting_approval: 1 },
                tool_actions: 5,
                tasks_total: 5,
                tasks_completed: 5,
                pending_tasks: 0,
                overdue_tasks: 0,
                pending_approvals: 1,
                blocked_injections: 1,
                success_rate: 100,
                estimated_minutes_saved: 15,
                manual_minutes_baseline: 25,
                agent_minutes_actual: 0.4,
                assumption: '3 manual minutes per tool action',
              },
              upcoming_deadlines: [],
              recent_activity: [],
              recent_documents: [],
              app_by_status: { Applied: 1 },
              active_workflows: 1,
            }),
          };
        }
        return { ok: true, json: async () => [] };
      })
    );
  });

  it('renders dashboard KPIs and navigates across pages', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('Total Documents')).toBeInTheDocument());
    expect(screen.getByText('SafetyCheckpoint Active')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Task Manager'));
    await waitFor(() => expect(screen.getByText(/Task Manager \(/)).toBeInTheDocument());

    fireEvent.click(screen.getByText('Approval Center'));
    await waitFor(() => expect(screen.getByText(/Pending Human Approvals/)).toBeInTheDocument());
  });
});
