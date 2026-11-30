// Workless — TypeScript types

/**
 * Arbitrary structured payload coming from the API (step config, condition
 * expressions, log/execution data). `unknown` forces callers to narrow before
 * using a value, unlike `any` which silently disables type checking.
 */
export type JsonObject = Record<string, unknown>;

export interface Workspace {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Workflow {
  id: number;
  workspace_id: number;
  name: string;
  description: string | null;
  status: 'draft' | 'active' | 'paused' | 'archived';
  tags: string[] | null;
  max_concurrent?: number | null;
  created_at: string;
  updated_at: string;
  /** Content revision returned by GET /workflows/{id}; send it back on writes. */
  rev?: string;
}

export type StepType =
  | 'trigger'
  | 'webhook'
  | 'schedule'
  | 'action'
  | 'condition'
  | 'delay'
  | 'loop'
  | 'transform'
  | 'http_request'
  | 'email'
  | 'email_send'
  | 'discord_message'
  | 'slack_message'
  | 'telegram_message'
  | 'error_handler'
  | 'approval'
  | 'code'
  | 'ai'
  | 'database_query'
  | 'sub_workflow'
  | 'file_upload';

export interface Step {
  id: number;
  workflow_id: number;
  step_type: StepType;
  config: JsonObject;
  position_x: number | null;
  position_y: number | null;
  label: string | null;
  created_at: string;
  updated_at: string;
}

export interface StepConnection {
  id: number;
  workflow_id: number;
  source_step_id: number;
  target_step_id: number;
  type: 'success' | 'error';
  source_port: string | null;
  target_port: string | null;
  condition_expression: JsonObject | null;
  created_at: string;
}

export interface Execution {
  id: number;
  workflow_id: number;
  workflow?: { id: number; name: string };
  workflow_version_id: number | null;
  triggered_by: 'manual' | 'webhook' | 'schedule';
  status: 'pending' | 'running' | 'paused' | 'completed' | 'completed_with_errors' | 'failed' | 'cancelled';
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  error_message: string | null;
  created_at: string;
  /** Present on `GET /executions/{id}` responses. */
  step_results?: ExecutionStepResult[];
  logs?: ExecutionLog[];
}

export interface ExecutionLog {
  id: number;
  execution_id: number;
  step_id: number | null;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  data: JsonObject | null;
  created_at: string;
}

export interface ExecutionStepResult {
  id: number;
  execution_id: number;
  step_id: number;
  status: 'pending' | 'running' | 'completed' | 'skipped' | 'failed';
  input_data: JsonObject | null;
  output_data: JsonObject | null;
  started_at: string | null;
  completed_at: string | null;
  attempt_number: number;
  /** How many times this step ran in the execution (loop bodies run once per pass). */
  pass?: number;
  error_message: string | null;
  step?: Step;
}

export interface Integration {
  id: number;
  workspace_id: number;
  type: string;
  created_at: string;
}

export interface WorkflowDefinition {
  version: number;
  steps: StepDefinition[];
  connections: ConnectionDefinition[];
}

export interface StepDefinition {
  id: string;
  type: StepType;
  label: string;
  config: JsonObject;
  position?: { x: number; y: number };
}

export interface ConnectionDefinition {
  from: string;
  to: string;
  condition?: JsonObject;
}

export interface Webhook {
  id: number;
  workflow_id: number;
  step_id: number;
  token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  /** Role in the active workspace: `admin` may archive, connect credentials, rotate webhooks. */
  role: 'admin' | 'member' | null;
  workspace?: { id: number; name: string; slug: string } | null;
}

export interface AnalyticsSummary {
  window_days: number;
  totals: {
    workflows: number;
    active_workflows: number;
    executions: number;
    succeeded: number;
    failed: number;
    running: number;
    success_rate: number | null;
    avg_duration_ms: number | null;
    median_duration_ms: number | null;
  };
  by_status: Record<string, number>;
  daily: { date: string; succeeded: number; failed: number; total: number }[];
  workflows: {
    id: number;
    name: string;
    executions: number;
    succeeded: number;
    success_rate: number | null;
    avg_duration_ms: number | null;
  }[];
}
