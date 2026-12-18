import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseExampleToSchema } from './parser.js';
import type { EnvSchema, EnvValueType, EnvVarRule } from './types.js';

const VALID_TYPES = new Set<EnvValueType>([
  'string',
  'number',
  'boolean',
  'url',
  'port',
  'enum',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates that a parsed schema object conforms to `EnvSchema`.
 */
export function assertValidSchema(raw: unknown, sourceLabel = 'schema'): EnvSchema {
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid ${sourceLabel}: expected a JSON object mapping variable names to rules.`);
  }

  const schema: EnvSchema = {};

  for (const [key, rawRule] of Object.entries(raw)) {
    if (!isPlainObject(rawRule)) {
      throw new Error(`Invalid rule for "${key}" in ${sourceLabel}: expected an object.`);
    }

    const rule: EnvVarRule = {};

    if (rawRule['type'] !== undefined) {
      if (typeof rawRule['type'] !== 'string' || !VALID_TYPES.has(rawRule['type'] as EnvValueType)) {
        throw new Error(
          `Invalid type "${String(rawRule['type'])}" for "${key}" in ${sourceLabel}. Expected one of: ${Array.from(VALID_TYPES).join(', ')}.`
        );
      }
      rule.type = rawRule['type'] as EnvValueType;
    }

    if (rawRule['required'] !== undefined) {
      if (typeof rawRule['required'] !== 'boolean') {
        throw new Error(`Invalid "required" field for "${key}" in ${sourceLabel}: expected boolean.`);
      }
      rule.required = rawRule['required'];
    }

    if (rawRule['default'] !== undefined) {
      const def = rawRule['default'];
      if (typeof def !== 'string' && typeof def !== 'number' && typeof def !== 'boolean') {
        throw new Error(
          `Invalid "default" field for "${key}" in ${sourceLabel}: expected string, number, or boolean.`
        );
      }
      rule.default = def;
    }

    if (rawRule['values'] !== undefined) {
      if (!Array.isArray(rawRule['values']) || !rawRule['values'].every((v) => typeof v === 'string')) {
        throw new Error(`Invalid "values" field for "${key}" in ${sourceLabel}: expected string[].`);
      }
      rule.values = rawRule['values'];
    }

    if (rule.type === 'enum' && (!rule.values || rule.values.length === 0)) {
      throw new Error(`Rule for "${key}" in ${sourceLabel} has type "enum" but no "values" array.`);
    }

    if (rawRule['pattern'] !== undefined) {
      if (typeof rawRule['pattern'] !== 'string' && !(rawRule['pattern'] instanceof RegExp)) {
        throw new Error(`Invalid "pattern" field for "${key}" in ${sourceLabel}: expected string or RegExp.`);
      }
      if (typeof rawRule['pattern'] === 'string') {
        try {
          new RegExp(rawRule['pattern']);
        } catch (err) {
          throw new Error(
            `Invalid regex pattern for "${key}" in ${sourceLabel}: ${(err as Error).message}`
          );
        }
      }
      rule.pattern = rawRule['pattern'];
    }

    if (rawRule['description'] !== undefined) {
      if (typeof rawRule['description'] !== 'string') {
        throw new Error(`Invalid "description" field for "${key}" in ${sourceLabel}: expected string.`);
      }
      rule.description = rawRule['description'];
    }

    if (rawRule['allowEmpty'] !== undefined) {
      if (typeof rawRule['allowEmpty'] !== 'boolean') {
        throw new Error(`Invalid "allowEmpty" field for "${key}" in ${sourceLabel}: expected boolean.`);
      }
      rule.allowEmpty = rawRule['allowEmpty'];
    }

    schema[key] = rule;
  }

  return schema;
}

export interface LoadedSchema {
  schema: EnvSchema;
  sourcePath: string;
  kind: 'json' | 'example' | 'module';
}

/**
 * Resolves and loads a schema from an explicit path or default locations
 * (`.envguard.json`, then `.env.example`) in `cwd`.
 */
export function loadSchemaSync(schemaPath?: string, cwd: string = process.cwd()): LoadedSchema {
  let resolvedPath: string;

  if (schemaPath) {
    resolvedPath = path.resolve(cwd, schemaPath);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Schema file not found: ${resolvedPath}`);
    }
  } else {
    const defaultJson = path.resolve(cwd, '.envguard.json');
    const defaultExample = path.resolve(cwd, '.env.example');
    if (fs.existsSync(defaultJson)) {
      resolvedPath = defaultJson;
    } else if (fs.existsSync(defaultExample)) {
      resolvedPath = defaultExample;
    } else {
      throw new Error(
        `No schema found. Expected ".envguard.json" or ".env.example" in ${cwd}, or pass --schema.`
      );
    }
  }

  const fileName = path.basename(resolvedPath).toLowerCase();

  if (fileName.endsWith('.json')) {
    const rawText = fs.readFileSync(resolvedPath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      throw new Error(`Failed to parse JSON schema ${resolvedPath}: ${(err as Error).message}`);
    }
    return {
      schema: assertValidSchema(parsed, resolvedPath),
      sourcePath: resolvedPath,
      kind: 'json',
    };
  }

  if (fileName.endsWith('.js') || fileName.endsWith('.mjs') || fileName.endsWith('.cjs')) {
    throw new Error(
      `Module schema "${resolvedPath}" requires async loading. Use loadSchema() instead of loadSchemaSync().`
    );
  }

  // Treat anything else (e.g. .env.example, .env.template) as an example env file
  const content = fs.readFileSync(resolvedPath, 'utf8');
  return {
    schema: parseExampleToSchema(content),
    sourcePath: resolvedPath,
    kind: 'example',
  };
}

/**
 * Async version of `loadSchemaSync` that also supports `.js` / `.mjs` / `.cjs` schema modules.
 */
export async function loadSchema(
  schemaPath?: string,
  cwd: string = process.cwd()
): Promise<LoadedSchema> {
  if (schemaPath) {
    const resolvedPath = path.resolve(cwd, schemaPath);
    const lower = resolvedPath.toLowerCase();
    if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
      if (!fs.existsSync(resolvedPath)) {
        throw new Error(`Schema file not found: ${resolvedPath}`);
      }
      const mod = (await import(pathToFileURL(resolvedPath).href)) as {
        default?: unknown;
        schema?: unknown;
      };
      const raw = mod.default ?? mod.schema;
      return {
        schema: assertValidSchema(raw, resolvedPath),
        sourcePath: resolvedPath,
        kind: 'module',
      };
    }
  }

  return loadSchemaSync(schemaPath, cwd);
}
