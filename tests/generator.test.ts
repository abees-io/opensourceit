import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateEnvTypes, generateSchemaFromEnv } from '../src/generator.js';
import { parseEnv } from '../src/parser.js';

describe('generateSchemaFromEnv', () => {
  it('generates schema rules from parsed env content', () => {
    const parsed = parseEnv(`
# HTTP listen port
APP_PORT=4000
REDIS_URL=redis://localhost:6379
FEATURE_X=true
# @optional
SENTRY_DSN=
`);
    const schema = generateSchemaFromEnv(parsed);
    assert.equal(schema['APP_PORT']?.type, 'port');
    assert.equal(schema['APP_PORT']?.description, 'HTTP listen port');
    assert.equal(schema['REDIS_URL']?.type, 'url');
    assert.equal(schema['FEATURE_X']?.type, 'boolean');
    assert.equal(schema['SENTRY_DSN']?.required, false);
  });
});

describe('generateEnvTypes', () => {
  it('generates strict ProcessEnv TypeScript declarations', () => {
    const dts = generateEnvTypes({
      PORT: { type: 'port', required: true, description: 'Server port' },
      NODE_ENV: { type: 'enum', values: ['dev', 'prod'], required: true },
      DEBUG: { type: 'boolean', required: false },
      API_URL: { type: 'url', default: 'https://api.example.com' },
    });

    assert.match(dts, /declare namespace NodeJS/);
    assert.match(dts, /interface ProcessEnv/);
    assert.match(dts, /readonly PORT: `\$\{number\}`;/);
    assert.match(dts, /readonly NODE_ENV: 'dev' \| 'prod';/);
    assert.match(dts, /readonly DEBUG\?: 'true' \| 'false' \| '1' \| '0' \| 'yes' \| 'no';/);
    assert.match(dts, /readonly API_URL: string;/);
    assert.match(dts, /Server port/);
  });
});
