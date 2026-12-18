import type {
  EnvSchema,
  EnvValueType,
  EnvVarRule,
  ValidateOptions,
  ValidationErrorItem,
  ValidationResult,
  ValidationWarningItem,
} from './types.js';

function coerceAndValidateType(
  key: string,
  rawValue: string,
  type: EnvValueType,
  rule: EnvVarRule
): { ok: true; value: string | number | boolean } | { ok: false; error: ValidationErrorItem } {
  switch (type) {
    case 'string': {
      return { ok: true, value: rawValue };
    }

    case 'number': {
      const trimmed = rawValue.trim();
      if (trimmed === '') {
        return {
          ok: false,
          error: {
            key,
            code: 'INVALID_TYPE',
            message: `Variable "${key}" must be a valid number, received empty string.`,
            expected: 'number',
            actual: rawValue,
          },
        };
      }
      const num = Number(trimmed);
      if (!Number.isFinite(num)) {
        return {
          ok: false,
          error: {
            key,
            code: 'INVALID_TYPE',
            message: `Variable "${key}" must be a valid number, received "${rawValue}".`,
            expected: 'number',
            actual: rawValue,
          },
        };
      }
      return { ok: true, value: num };
    }

    case 'port': {
      const trimmed = rawValue.trim();
      if (!/^\d+$/.test(trimmed)) {
        return {
          ok: false,
          error: {
            key,
            code: 'INVALID_TYPE',
            message: `Variable "${key}" must be a valid port (1-65535), received "${rawValue}".`,
            expected: 'port (1-65535)',
            actual: rawValue,
          },
        };
      }
      const port = Number(trimmed);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return {
          ok: false,
          error: {
            key,
            code: 'INVALID_TYPE',
            message: `Variable "${key}" must be a valid port between 1 and 65535, received "${rawValue}".`,
            expected: 'port (1-65535)',
            actual: rawValue,
          },
        };
      }
      return { ok: true, value: port };
    }

    case 'boolean': {
      const normalized = rawValue.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
        return { ok: true, value: true };
      }
      if (normalized === 'false' || normalized === '0' || normalized === 'no') {
        return { ok: true, value: false };
      }
      return {
        ok: false,
        error: {
          key,
          code: 'INVALID_TYPE',
          message: `Variable "${key}" must be a boolean (true/false/1/0/yes/no), received "${rawValue}".`,
          expected: 'boolean',
          actual: rawValue,
        },
      };
    }

    case 'url': {
      const trimmed = rawValue.trim();
      try {
        new URL(trimmed);
        return { ok: true, value: trimmed };
      } catch {
        return {
          ok: false,
          error: {
            key,
            code: 'INVALID_TYPE',
            message: `Variable "${key}" must be a valid URL, received "${rawValue}".`,
            expected: 'url',
            actual: rawValue,
          },
        };
      }
    }

    case 'enum': {
      const allowed = rule.values ?? [];
      if (!allowed.includes(rawValue)) {
        return {
          ok: false,
          error: {
            key,
            code: 'INVALID_ENUM',
            message: `Variable "${key}" must be one of [${allowed.join(', ')}], received "${rawValue}".`,
            expected: allowed.join(' | '),
            actual: rawValue,
          },
        };
      }
      return { ok: true, value: rawValue };
    }
  }
}

/**
 * Validates a key-value map of environment variables against an `EnvSchema`.
 */
export function validateEnv(
  rawEnv: Record<string, string>,
  schema: EnvSchema,
  options: ValidateOptions = {}
): ValidationResult {
  const errors: ValidationErrorItem[] = [];
  const warnings: ValidationWarningItem[] = [];
  const env: Record<string, string | number | boolean> = {};
  const raw: Record<string, string> = {};

  for (const [key, rule] of Object.entries(schema)) {
    const hasKey = Object.prototype.hasOwnProperty.call(rawEnv, key);
    let rawValue = hasKey ? rawEnv[key] : undefined;

    if (rawValue === undefined) {
      if (rule.default !== undefined) {
        rawValue = String(rule.default);
      } else {
        const isRequired = rule.required !== false;
        if (isRequired) {
          errors.push({
            key,
            code: 'MISSING_REQUIRED',
            message: `Missing required environment variable "${key}".`,
          });
        }
        continue;
      }
    }

    if (rawValue === '') {
      if (rule.allowEmpty) {
        raw[key] = '';
        env[key] = '';
        continue;
      }
      if (rule.required !== false) {
        errors.push({
          key,
          code: 'EMPTY_VALUE',
          message: `Environment variable "${key}" is set but empty.`,
        });
        continue;
      }
      // Optional and empty without allowEmpty: treat as unset
      continue;
    }

    const expectedType: EnvValueType = rule.type ?? 'string';
    const typeCheck = coerceAndValidateType(key, rawValue, expectedType, rule);

    if (!typeCheck.ok) {
      errors.push(typeCheck.error);
      continue;
    }

    if (rule.pattern !== undefined) {
      const regex =
        typeof rule.pattern === 'string' ? new RegExp(rule.pattern) : rule.pattern;
      if (!regex.test(rawValue)) {
        errors.push({
          key,
          code: 'PATTERN_MISMATCH',
          message: `Variable "${key}" does not match pattern ${regex.toString()}.`,
          expected: regex.toString(),
          actual: rawValue,
        });
        continue;
      }
    }

    raw[key] = rawValue;
    env[key] = typeCheck.value;
  }

  for (const key of Object.keys(rawEnv)) {
    if (!Object.prototype.hasOwnProperty.call(schema, key)) {
      warnings.push({
        key,
        code: 'UNUSED_KEY',
        message: `Unused environment variable "${key}" is not defined in schema.`,
      });
    }
  }

  const valid = errors.length === 0 && (!options.strict || warnings.length === 0);

  return {
    valid,
    env,
    raw,
    errors,
    warnings,
  };
}
