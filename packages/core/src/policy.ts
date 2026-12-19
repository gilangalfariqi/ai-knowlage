import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { DEFAULT_POLICY, PolicyConfigSchema } from '@ai-knowledge/shared';
import type { ClientProfile, PolicyConfig } from '@ai-knowledge/shared';

export function loadProjectPolicy(projectRootPath: string): PolicyConfig {
  const policyPath = path.join(projectRootPath, '.ai-knowledge', 'policy.yaml');
  if (!fs.existsSync(policyPath)) {
    return DEFAULT_POLICY;
  }

  const rawText = fs.readFileSync(policyPath, 'utf8');
  const parsedYaml = parseYaml(rawText) as Record<string, unknown> | null;
  if (!parsedYaml || typeof parsedYaml !== 'object') {
    return DEFAULT_POLICY;
  }

  const merged = {
    ...DEFAULT_POLICY,
    ...parsedYaml,
    profiles: {
      ...DEFAULT_POLICY.profiles,
      ...(typeof parsedYaml['profiles'] === 'object' && parsedYaml['profiles'] !== null
        ? (parsedYaml['profiles'] as Record<string, unknown>)
        : {}),
    },
    web: {
      ...DEFAULT_POLICY.web,
      ...(typeof parsedYaml['web'] === 'object' && parsedYaml['web'] !== null
        ? (parsedYaml['web'] as Record<string, unknown>)
        : {}),
    },
    full_scan: {
      ...DEFAULT_POLICY.full_scan,
      ...(typeof parsedYaml['full_scan'] === 'object' && parsedYaml['full_scan'] !== null
        ? (parsedYaml['full_scan'] as Record<string, unknown>)
        : {}),
    },
  };

  return PolicyConfigSchema.parse(merged);
}

export function resolveClientProfile(policy: PolicyConfig, client: string): ClientProfile {
  return (
    policy.profiles[client] ??
    policy.profiles['antigravity'] ?? {
      budget_tokens: 20000,
      max_file_tokens: 4000,
    }
  );
}

export function readProjectPolicyYaml(projectRootPath: string): {
  yaml: string;
  isCustom: boolean;
  policy: PolicyConfig;
} {
  const policyPath = path.join(projectRootPath, '.ai-knowledge', 'policy.yaml');
  if (fs.existsSync(policyPath)) {
    const yamlText = fs.readFileSync(policyPath, 'utf8');
    return {
      yaml: yamlText,
      isCustom: true,
      policy: loadProjectPolicy(projectRootPath),
    };
  }
  return {
    yaml: stringifyYaml(DEFAULT_POLICY),
    isCustom: false,
    policy: DEFAULT_POLICY,
  };
}

export function saveProjectPolicyYaml(projectRootPath: string, yamlText: string): PolicyConfig {
  const parsedYaml = parseYaml(yamlText) as Record<string, unknown> | null;
  if (!parsedYaml || typeof parsedYaml !== 'object') {
    throw new Error('Policy YAML must be a valid mapping object.');
  }
  const validated = PolicyConfigSchema.parse(parsedYaml);
  const policyPath = path.join(projectRootPath, '.ai-knowledge', 'policy.yaml');
  fs.mkdirSync(path.dirname(policyPath), { recursive: true });
  fs.writeFileSync(policyPath, yamlText, 'utf8');
  return validated;
}
