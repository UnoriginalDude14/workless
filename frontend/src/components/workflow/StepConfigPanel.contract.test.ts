import { describe, expect, it } from "vitest";
import {
  KNOWN_STEP_TYPES,
  getFieldsForStepType,
} from "./StepConfigPanel";

/**
 * The panel is the only way to write a step's config in the canvas. A field
 * whose key no runner reads is worse than a missing field: the step saves, the
 * run succeeds, and the value never arrives (#89).
 *
 * The whitelist below is what the engine actually reads, taken from each
 * runner's `$config[...]` accesses. Keep it next to the code it describes: a
 * new key in a form must come with the runner line that reads it.
 */
const KEYS_THE_ENGINE_READS: Record<string, string[]> = {
  trigger: ["webhook_url"],
  webhook: ["webhook_url"],
  http_request: ["body", "headers", "method", "timeout", "url"],
  condition: ["field", "operator", "value"],
  delay: ["delay_seconds"],
  email: [
    "body",
    "encryption",
    "from_address",
    "from_name",
    "host",
    "password",
    "port",
    "subject",
    "to",
    "username",
  ],
  email_send: [
    "body",
    "encryption",
    "from_address",
    "from_name",
    "host",
    "password",
    "port",
    "subject",
    "to",
    "username",
  ],
  discord_message: [
    "content",
    "embeds",
    "message",
    "timeout",
    "url",
    "webhook_url",
    "username",
    "avatar_url",
    "thread_name",
  ],
  slack_message: [
    "blocks",
    "message",
    "mrkdwn",
    "text",
    "timeout",
    "url",
    "webhook_url",
    "channel",
    "username",
    "icon_emoji",
    "icon_url",
  ],
  telegram_message: [
    "bot_token",
    "chat_id",
    "disable_web_page_preview",
    "message",
    "parse_mode",
    "text",
    "timeout",
  ],
  // The cron is drawn by <CronField>; the node's own row is written by the
  // builder actions, not by a runner config.
  schedule: [],
  // Since #89 the runner takes a dataset, never SQL: the engine builds the
  // statement and injects the tenant predicate.
  database_query: ["dataset", "limit"],
  sub_workflow: ["include_input", "input", "max_depth", "workflow", "workflow_id"],
  file_upload: ["base64", "content", "disk", "filename", "path", "raw", "visibility"],
  transform: [
    "field",
    "fields",
    "format",
    "operation",
    "prefix",
    "separator",
    "source_field",
    "suffix",
    "template",
  ],
  code: ["code", "timeout"],
  // The runner reads no config at all: it reports the failure it was routed.
  error_handler: [],
  approval: ["approval_options", "message"],
  loop: ["condition_field", "condition_operator", "condition_value", "max_iterations"],
  ai: [
    "api_key",
    "base_url",
    "max_tokens",
    "model",
    "prompt",
    "provider",
    "system",
    "temperature",
    "timeout",
  ],
};

const DATASETS = ["executions", "workflows", "steps"];

describe("StepConfigPanel — les formulaires écrivent les clés que les runners lisent", () => {
  it("chaque type connu a une liste blanche, pour qu'un nouveau type ne passe pas sans elle", () => {
    const missing = Array.from(KNOWN_STEP_TYPES).filter(
      (type) => !(type in KEYS_THE_ENGINE_READS)
    );

    expect(missing).toEqual([]);
  });

  it("aucune clé écrite n'est ignorée par l'engine", () => {
    const violations: string[] = [];

    for (const type of KNOWN_STEP_TYPES) {
      const allowed = KEYS_THE_ENGINE_READS[type] ?? [];

      for (const field of getFieldsForStepType(type, DATASETS)) {
        // `label` is not config: it is saved on the step's own column.
        if (field.key === "label") continue;
        if (!allowed.includes(field.key)) {
          violations.push(`${type}.${field.key}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("database_query propose un dataset et n'écrit plus de SQL", () => {
    const keys = getFieldsForStepType("database_query", DATASETS).map((field) => field.key);

    expect(keys).toContain("dataset");
    expect(keys).not.toContain("query");
    expect(keys).not.toContain("bindings");
    expect(keys).not.toContain("connection");
  });

  it("le select de dataset vient de l'API, pas d'une copie dans le client", () => {
    const dataset = getFieldsForStepType("database_query", ["executions"]).find(
      (field) => field.key === "dataset"
    );

    expect(dataset?.options?.map((option) => option.value)).toEqual(["executions"]);
  });

  it("transform écrit operation et source_field, pas du code que rien n'exécute", () => {
    const keys = getFieldsForStepType("transform", DATASETS).map((field) => field.key);

    expect(keys).toContain("operation");
    expect(keys).toContain("source_field");
    expect(keys).not.toContain("code");
  });
});
