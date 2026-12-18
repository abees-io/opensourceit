import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv, parseExampleToSchema } from '../src/parser.js';

describe('parseEnv', () => {
  it('parses basic key=value pairs, comments, and blank lines', () => {
    const input = `
# Database configuration
DATABASE_URL=postgres://localhost:5432/app
PORT=3000

# Feature flag
ENABLE_CACHE=true
`;
    const result = parseEnv(input);
    assert.deepEqual(result.values, {
      DATABASE_URL: 'postgres://localhost:5432/app',
      PORT: '3000',
      ENABLE_CACHE: 'true',
    });
    assert.equal(result.comments['DATABASE_URL'], 'Database configuration');
    assert.equal(result.comments['ENABLE_CACHE'], 'Feature flag');
    assert.equal(result.warnings.length, 0);
  });

  it('supports export prefix, single/double/backtick quotes, and inline comments', () => {
    const input = `
export API_KEY="secret\\"value\\nline2" # inline double
LITERAL='single # not comment' # inline single
BACKTICK=\`multi
line\`
UNQUOTED=hello # trailing comment
HASH_IN_URL=https://example.com/#section
EMPTY_VAL=
`;
    const result = parseEnv(input);
    assert.equal(result.values['API_KEY'], 'secret"value\nline2');
    assert.equal(result.values['LITERAL'], 'single # not comment');
    assert.equal(result.values['BACKTICK'], 'multi\nline');
    assert.equal(result.values['UNQUOTED'], 'hello');
    assert.equal(result.values['HASH_IN_URL'], 'https://example.com/#section');
    assert.equal(result.values['EMPTY_VAL'], '');
    assert.equal(result.warnings.length, 0);
  });

  it('supports multiline double-quoted and single-quoted values and BOM', () => {
    const input = '\uFEFFPRIVATE_KEY="line1\nline2\nline3"\r\nSINGLE_MULTI=\'a\nb\'';
    const result = parseEnv(input);
    assert.equal(result.values['PRIVATE_KEY'], 'line1\nline2\nline3');
    assert.equal(result.values['SINGLE_MULTI'], 'a\nb');
    assert.equal(result.warnings.length, 0);
  });

  it('records warnings for malformed lines and unterminated quotes without throwing', () => {
    const input = `
MALFORMED_LINE_WITHOUT_EQUALS
123_INVALID=abc
GOOD_KEY=ok
UNCLOSED="hello
`;
    const result = parseEnv(input);
    assert.equal(result.values['GOOD_KEY'], 'ok');
    assert.equal(result.warnings.length, 3);
  });
});

describe('parseExampleToSchema', () => {
  it('infers types, optionality, and annotations from .env.example', () => {
    const example = `
# Server port
PORT=8080
# Database connection
DATABASE_URL=postgres://localhost:5432/mydb
DEBUG=false
# @type enum(development,staging,production)
NODE_ENV=development
# @optional API timeout in ms
TIMEOUT_MS=5000
`;
    const schema = parseExampleToSchema(example);
    assert.equal(schema['PORT']?.type, 'port');
    assert.equal(schema['PORT']?.required, true);
    assert.equal(schema['DATABASE_URL']?.type, 'url');
    assert.equal(schema['DEBUG']?.type, 'boolean');
    assert.equal(schema['NODE_ENV']?.type, 'enum');
    assert.deepEqual(schema['NODE_ENV']?.values, ['development', 'staging', 'production']);
    assert.equal(schema['TIMEOUT_MS']?.type, 'number');
    assert.equal(schema['TIMEOUT_MS']?.required, false);
    assert.equal(schema['TIMEOUT_MS']?.description, 'API timeout in ms');
  });
});
