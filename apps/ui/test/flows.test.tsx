// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App.js';
import { setApiTokenForTest } from '../src/lib/api.js';

function renderAt(initialRoute: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('UI E2E Flows: Router Playground & Handoff/Inbox', () => {
  beforeEach(() => {
    setApiTokenForTest('ui-test-token');
    if (typeof globalThis.ResizeObserver === 'undefined') {
      vi.stubGlobal(
        'ResizeObserver',
        class ResizeObserver {
          observe(): void {}
          unobserve(): void {}
          disconnect(): void {}
        },
      );
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setApiTokenForTest(null);
  });

  it('runs Router Playground simulation and displays level, Kenapa? reason, and read list', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/projects')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              projects: [
                {
                  id: 1,
                  name: 'sample-repo',
                  root_path: '/repo',
                  created_at: '2026-12-20',
                  last_indexed_at: '2026-12-20',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/api/router/simulate')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              plan: {
                plan_id: 'pl_ui_123',
                level: 'L1',
                reason: "rule 'explicit-path' matched (paths=1)",
                signals: {
                  task_type: 'bug',
                  scope: 'single_file',
                  explicit_paths: ['src/lib/currency.ts'],
                  symbols: [],
                },
                read: [
                  {
                    path: 'src/lib/currency.ts',
                    ranges: [[1, 20]],
                    why: 'explicitly referenced path',
                  },
                ],
                knowledge: [],
                skip: ['node_modules/**'],
                web: { needed: false, reason: null, cache_hits: [] },
                budget_tokens: 20000,
                estimated_tokens: 550,
                needs_confirmation: false,
                escalate_if: [],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    vi.stubGlobal('fetch', fetchMock);
    renderAt('/playground');

    const taskInput = await screen.findByLabelText('Task Description');
    fireEvent.change(taskInput, {
      target: { value: 'Fix rounding in src/lib/currency.ts' },
    });

    const runBtn = screen.getByRole('button', { name: 'Run Simulation' });
    fireEvent.click(runBtn);

    await waitFor(() => {
      expect(screen.getByTestId('plan-level').textContent).toBe('L1');
    });
    expect(screen.getByTestId('plan-reason').textContent).toContain('explicit-path');
    expect(screen.getByText('src/lib/currency.ts')).toBeTruthy();
  });

  it('approves a pending Claude Desktop brief in Handoff/Inbox and moves it to Brief Aktif', async () => {
    let approved = false;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/inbox/ibx_1/approve') && init?.method === 'POST') {
        approved = true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              inboxId: 'ibx_1',
              status: 'approved',
              createdBriefId: 'br_101',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/api/inbox')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: approved
                ? []
                : [
                    {
                      id: 'ibx_1',
                      item_type: 'brief',
                      project: 'sample-repo',
                      title: 'Brief Checkout WhatsApp',
                      body_md: 'Kirim notifikasi pesanan ke WhatsApp.',
                      metadata_json: '{"acceptance":["Ada nomor order"]}',
                      status: 'pending_review',
                      created_at: '2026-12-20 00:00:00',
                    },
                  ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/api/briefs')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              briefs: approved
                ? [
                    {
                      id: 'br_101',
                      project: 'sample-repo',
                      title: 'Brief Checkout WhatsApp',
                      body_md: 'Kirim notifikasi pesanan ke WhatsApp.',
                      acceptance: ['Ada nomor order'],
                      status: 'active',
                      created_at: '2026-12-20 00:00:00',
                    },
                  ]
                : [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    vi.stubGlobal('fetch', fetchMock);
    renderAt('/handoff');

    expect(await screen.findByText('Brief Checkout WhatsApp')).toBeTruthy();

    const approveBtn = screen.getByRole('button', { name: 'Approve & Save' });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(screen.getByText('Inbox is clear! No pending briefs or proposals.')).toBeTruthy();
    });
    expect(screen.getByText('br_101')).toBeTruthy();
  });

  it('displays Dashboard ROI savings, toggles EN/ID language live, and opens Ctrl+K Command Palette', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/dashboard')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              totalPlans: 12,
              estimatedTokensUsed: 40000,
              estimatedBaselineTokens: 160000,
              estimatedTokensSaved: 120000,
              levelDistribution: [
                { level: 'L0', count: 2 },
                { level: 'L1', count: 7 },
                { level: 'L2', count: 3 },
              ],
              webNeededCount: 1,
              totalMcpCalls: 20,
              orphanCallCount: 1,
              orphanCallRatePct: 5,
              pendingInboxCount: 0,
              totalDocs: 4,
              projects: [],
              recentLogs: [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      if (url.endsWith('/api/knowledge')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              docs: [
                {
                  id: 1,
                  path: 'conventions/cloudflare-security.md',
                  title: 'Cloudflare Edge Security Baseline',
                  type: 'convention',
                  tags: ['security', 'cloudflare'],
                  readWhen: 'always',
                  status: 'approved',
                  owner: 'platform',
                  lastReviewed: '2026-12-20',
                  estimatedTokens: 320,
                  updatedAt: '2026-12-20',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    vi.stubGlobal('fetch', fetchMock);
    renderAt('/');

    expect(await screen.findByText('Token & Cost Savings ROI')).toBeTruthy();
    expect(screen.getByText('75%')).toBeTruthy();
    expect(screen.getByText('$0.36')).toBeTruthy();

    // Toggle EN -> ID live
    const langBtn = screen.getByRole('button', { name: 'Switch Language (EN / ID)' });
    fireEvent.click(langBtn);

    expect(await screen.findByText('Dashboard Konteks')).toBeTruthy();
    expect(screen.getByText('ROI Penghematan Token & Biaya')).toBeTruthy();

    // Open Command Palette via Ctrl+K and verify Vault docs appear
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Command Palette' })).toBeTruthy();
    expect(await screen.findByText('Cloudflare Edge Security Baseline')).toBeTruthy();
  });
});
