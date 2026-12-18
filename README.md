# envguard

**Zero-dependency CLI tool and TypeScript library to validate `.env` files against `.env.example` or JSON/JS schemas and auto-generate `env.d.ts` types.**

## Why envguard?

Misconfigured environment variables are one of the most common causes of production and CI/CD failures—missing secrets, invalid URLs, wrong ports, or stale keys left behind after refactors. Most solutions pull in heavy dependency trees.

**envguard** solves this with **zero runtime dependencies** (pure Node.js 18+ built-ins) and gives you:

- Safe `.env` / `.env.example` parsing (single/double/backtick quotes, multiline values, comments, `export` prefixes).
- Strict validation for `string`, `number`, `boolean`, `url`, `port`, `enum`, and `pattern` (RegExp).
- Unused variable detection (warnings by default, or fail in `--strict` mode).
- Auto-generated `.envguard.json` schemas (`envguard init`).
- Auto-generated `env.d.ts` for `NodeJS.ProcessEnv` (`envguard types`).
- Programmatic API (`loadEnv`, `validateEnv`) for runtime validation in Node.js apps.

---

## Installation

```bash
npm install -D envguard
# or use directly with npx
npx envguard check
```

---

## Quick Start

1. Generate a schema from your existing `.env.example` or `.env`:

```bash
npx envguard init
```

2. Validate your `.env` against `.envguard.json` (or `.env.example`):

```bash
npx envguard check
```

3. Generate strict TypeScript types for `process.env`:

```bash
npx envguard types
```

---

## CLI Usage

### `envguard check`

Validates `.env` against `.envguard.json` (or `.env.example` if no `.envguard.json` exists). Exits with code `1` on failure.

```bash
envguard check [options]
```

Options:
- `--env <path>`: Path to `.env` file (default: `.env`)
- `--schema <path>`: Path to `.envguard.json`, `.js`/`.mjs` schema, or `.env.example`
- `--example <path>`: Alias for `--schema`
- `--strict`: Treat unused keys in `.env` as errors
- `--process-env`: Include `process.env` variables (useful in CI/CD without a `.env` file)
- `-q, --quiet`: Suppress non-error output

### `envguard init`

Auto-generates `.envguard.json` from `.env.example` (preferred) or `.env`.

```bash
envguard init [--from .env.example] [--out .envguard.json] [--force]
```

### `envguard types`

Generates a strict `env.d.ts` file augmenting `NodeJS.ProcessEnv`.

```bash
envguard types [--schema .envguard.json] [--out env.d.ts]
```

---

## Schema Format (`.envguard.json`)

```json
{
  "PORT": {
    "type": "port",
    "required": true,
    "description": "HTTP server port"
  },
  "DATABASE_URL": {
    "type": "url",
    "required": true
  },
  "NODE_ENV": {
    "type": "enum",
    "values": ["development", "staging", "production"],
    "default": "development"
  },
  "API_KEY": {
    "type": "string",
    "pattern": "^sk_[a-zA-Z0-9]{16,}$",
    "required": true
  },
  "DEBUG": {
    "type": "boolean",
    "default": false
  }
}
```

---

## Programmatic API

```ts
import { loadEnv, validateEnv } from 'envguard';

// 1. Load .env, validate against .envguard.json (or .env.example), and populate process.env
const result = loadEnv({
  populateProcessEnv: true,
  throwOnError: true,
});

console.log(result.env.PORT); // coerced number

// 2. Validate an arbitrary record directly
const check = validateEnv(process.env as Record<string, string>, {
  PORT: { type: 'port', required: true },
  NODE_ENV: { type: 'enum', values: ['development', 'production'] },
});

if (!check.valid) {
  console.error(check.errors);
  process.exit(1);
}
```

---

## CI/CD Integration (GitHub Actions)

```yaml
- name: Validate environment variables
  run: npx envguard check --process-env --schema .envguard.json --strict
```

---

## License

[MIT](./LICENSE)
