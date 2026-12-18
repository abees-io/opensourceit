import fs from 'node:fs';
import path from 'node:path';
import { parseEnvFile } from './parser.js';
import { loadSchemaSync } from './schema.js';
import { validateEnv } from './validator.js';
import type { LoadEnvOptions, ValidationResult } from './types.js';

export { parseEnv, parseEnvFile, parseExampleToSchema } from './parser.js';
export { loadSchema, loadSchemaSync, assertValidSchema } from './schema.js';
export { validateEnv } from './validator.js';
export { generateEnvTypes, generateSchemaFromEnv } from './generator.js';
export type {
  EnvSchema,
  EnvValueType,
  EnvVarRule,
  GenerateTypesOptions,
  LoadEnvOptions,
  ParsedEnv,
  ParseWarning,
  ValidateOptions,
  ValidationErrorCode,
  ValidationErrorItem,
  ValidationResult,
  ValidationWarningCode,
  ValidationWarningItem,
} from './types.js';

/**
 * Loads an `.env` file, validates it against a schema (or `.env.example`),
 * optionally populates `process.env`, and returns the `ValidationResult`.
 */
export function loadEnv(options: LoadEnvOptions = {}): ValidationResult {
  const cwd = options.cwd ?? process.cwd();
  const envFile = path.resolve(cwd, options.envPath ?? '.env');

  let rawEnv: Record<string, string> = {};

  if (fs.existsSync(envFile)) {
    const parsed = parseEnvFile(envFile);
    rawEnv = { ...parsed.values };
  } else if (!options.includeProcessEnv) {
    throw new Error(`Environment file not found: ${envFile}`);
  }

  if (options.includeProcessEnv) {
    for (const [key, val] of Object.entries(process.env)) {
      if (val !== undefined && !Object.prototype.hasOwnProperty.call(rawEnv, key)) {
        rawEnv[key] = val;
      }
    }
  }

  const schema = options.schema ?? loadSchemaSync(options.schemaPath, cwd).schema;
  const result = validateEnv(rawEnv, schema, { strict: options.strict });

  if (options.populateProcessEnv) {
    for (const [key, val] of Object.entries(result.raw)) {
      if (options.overrideProcessEnv || process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }

  if (options.throwOnError && !result.valid) {
    const messages = result.errors.map((e) => `  - ${e.key}: ${e.message}`);
    if (options.strict && result.warnings.length > 0) {
      for (const w of result.warnings) {
        messages.push(`  - ${w.key}: ${w.message}`);
      }
    }
    throw new Error(`Environment validation failed:\n${messages.join('\n')}`);
  }

  return result;
}
