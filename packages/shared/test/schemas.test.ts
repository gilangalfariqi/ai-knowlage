import { describe, expect, it } from 'vitest';
import {
  ContextPlanSchema,
  PHASE0_TOOL_ORDER,
  RouteContextInputSchema,
  SaveBriefInputSchema,
  buildStubContextPlan,
  buildStubSaveBriefResult,
} from '../src/index.js';

describe('@ai-knowledge/shared schemas', () => {
  it('maintains deterministic Phase 0 tool order', () => {
    expect(PHASE0_TOOL_ORDER).toEqual(['route_context', 'save_brief']);
  });

  it('builds a valid stub context plan matching ContextPlanSchema', () => {
    const input = RouteContextInputSchema.parse({
      task: 'Fix discount calculation in checkout',
      project: 'sample-repo',
    });
    const plan = buildStubContextPlan(input);
    expect(() => ContextPlanSchema.parse(plan)).not.toThrow();
    expect(plan.level).toBe('L2');
    expect(plan.needs_confirmation).toBe(false);
    expect(plan.web.needed).toBe(false);
  });

  it('routes to L1 when explicit file hints are provided', () => {
    const input = RouteContextInputSchema.parse({
      task: 'Inspect currency formatter',
      project: 'sample-repo',
      hints: { files: ['src/lib/currency.ts'] },
    });
    const plan = buildStubContextPlan(input);
    expect(plan.level).toBe('L1');
    expect(plan.read).toHaveLength(1);
    expect(plan.read[0]?.path).toBe('src/lib/currency.ts');
  });

  it('validates save_brief input and builds stub response', () => {
    const input = SaveBriefInputSchema.parse({
      project: 'sample-repo',
      title: 'Add WhatsApp checkout notification',
      body_md: '## Goal\nSend order confirmation via WhatsApp.',
      acceptance: ['Message includes order ID', 'Retries on transient failure'],
    });
    const result = buildStubSaveBriefResult(input);
    expect(result.status).toBe('pending_review');
    expect(result.acceptance_count).toBe(2);
    expect(result.stored).toBe(false);
  });
});
