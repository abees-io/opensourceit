import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateEnv } from '../src/validator.js';
import type { EnvSchema } from '../src/types.js';

describe('validateEnv', () => {
  const schema: EnvSchema = {
    PORT: { type: 'port', required: true },
    API_URL: { type: 'url', required: true },
    DEBUG: { type: 'boolean', default: false },
    RETRIES: { type: 'number', required: false },
    NODE_ENV: { type: 'enum', values: ['development', 'staging', 'production'], required: true },
    API_KEY: { type: 'string', pattern: '^sk_[a-z0-9]{6,}$', required: true },
    OPTIONAL_EMPTY: { type: 'string', required: false, allowEmpty: true },
  };

  it('validates and coerces valid environment variables', () => {
    const result = validateEnv(
      {
        PORT: '3000',
        API_URL: 'https://api.example.com/v1',
        DEBUG: 'true',
        RETRIES: '5',
        NODE_ENV: 'production',
        API_KEY: 'sk_abc123',
        OPTIONAL_EMPTY: '',
      },
      schema
    );

    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
    assert.equal(result.warnings.length, 0);
    assert.equal(result.env['PORT'], 3000);
    assert.equal(result.env['DEBUG'], true);
    assert.equal(result.env['RETRIES'], 5);
    assert.equal(result.env['OPTIONAL_EMPTY'], '');
  });

  it('applies defaults when optional or defaulted keys are missing', () => {
    const result = validateEnv(
      {
        PORT: '8080',
        API_URL: 'https://example.com',
        NODE_ENV: 'development',
        API_KEY: 'sk_123456',
      },
      schema
    );

    assert.equal(result.valid, true);
    assert.equal(result.env['DEBUG'], false);
  });

  it('catches missing required keys, empty values, invalid types, enums, and patterns', () => {
    const result = validateEnv(
      {
        PORT: '99999',
        API_URL: 'not-a-url',
        DEBUG: 'maybe',
        NODE_ENV: 'qa',
        API_KEY: 'bad_key',
      },
      {
        ...schema,
        MISSING_KEY: { type: 'string', required: true },
        EMPTY_REQ: { type: 'string', required: true },
      }
    );

    assert.equal(result.valid, false);
    const codes = new Map(result.errors.map((e) => [e.key, e.code]));
    assert.equal(codes.get('PORT'), 'INVALID_TYPE');
    assert.equal(codes.get('API_URL'), 'INVALID_TYPE');
    assert.equal(codes.get('DEBUG'), 'INVALID_TYPE');
    assert.equal(codes.get('NODE_ENV'), 'INVALID_ENUM');
    assert.equal(codes.get('API_KEY'), 'PATTERN_MISMATCH');
    assert.equal(codes.get('MISSING_KEY'), 'MISSING_REQUIRED');
  });

  it('detects unused keys as warnings and fails in strict mode', () => {
    const raw = {
      PORT: '3000',
      API_URL: 'https://example.com',
      NODE_ENV: 'staging',
      API_KEY: 'sk_abcdef',
      EXTRA_UNUSED: '123',
    };

    const normal = validateEnv(raw, schema);
    assert.equal(normal.valid, true);
    assert.equal(normal.warnings.length, 1);
    assert.equal(normal.warnings[0]?.code, 'UNUSED_KEY');
    assert.equal(normal.warnings[0]?.key, 'EXTRA_UNUSED');

    const strict = validateEnv(raw, schema, { strict: true });
    assert.equal(strict.valid, false);
    assert.equal(strict.warnings.length, 1);
  });
});
