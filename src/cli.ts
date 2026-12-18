#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { colors } from './colors.js';
import { generateEnvTypes, generateSchemaFromEnv } from './generator.js';
import { parseEnvFile } from './parser.js';
import { loadSchema } from './schema.js';
import { validateEnv } from './validator.js';

const VERSION = '1.0.0';

function printHelp(): void {
  console.log(`
${colors.bold('envguard')} v${VERSION} — Zero-dependency .env validator & TypeScript type generator

${colors.bold('Usage:')}
  envguard <command> [options]

${colors.bold('Commands:')}
  check     Validate a .env file against a schema or .env.example (exits 1 on failure)
  init      Generate a .envguard.json schema from .env.example or .env
  types     Generate a strict env.d.ts TypeScript declaration file

${colors.bold('Options for "check":')}
  --env <path>        Path to .env file (default: ".env")
  --schema <path>     Path to schema (.envguard.json, .js, or .env.example)
  --example <path>    Alias for --schema
  --strict            Treat unused keys in .env as errors
  --process-env       Include process.env variables (useful in CI/CD)
  -q, --quiet         Suppress non-error output

${colors.bold('Options for "init":')}
  --from <path>       Source file (.env.example or .env)
  --out <path>        Output schema path (default: ".envguard.json")
  -f, --force         Overwrite existing output file

${colors.bold('Options for "types":')}
  --schema <path>     Path to schema (.envguard.json, .js, or .env.example)
  --example <path>    Alias for --schema
  --out <path>        Output declaration file path (default: "env.d.ts")

${colors.bold('Global Options:')}
  -h, --help          Show this help message
  -v, --version       Show version number
`);
}

interface ParsedArgs {
  command?: string;
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const flags: Record<string, string | boolean> = {};
  let command: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('-') && !command) {
      command = arg;
      continue;
    }

    if (arg === '-h' || arg === '--help') {
      flags['help'] = true;
    } else if (arg === '-v' || arg === '--version') {
      flags['version'] = true;
    } else if (arg === '-f' || arg === '--force') {
      flags['force'] = true;
    } else if (arg === '-q' || arg === '--quiet') {
      flags['quiet'] = true;
    } else if (arg === '--strict') {
      flags['strict'] = true;
    } else if (arg === '--process-env') {
      flags['process-env'] = true;
    } else if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        flags[key] = val;
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { command, flags };
}

function getStringFlag(
  flags: Record<string, string | boolean>,
  ...names: string[]
): string | undefined {
  for (const name of names) {
    const val = flags[name];
    if (typeof val === 'string') {
      return val;
    }
  }
  return undefined;
}

async function handleCheck(flags: Record<string, string | boolean>, cwd: string): Promise<number> {
  const envRel = getStringFlag(flags, 'env') ?? '.env';
  const schemaRel = getStringFlag(flags, 'schema', 'example');
  const strict = Boolean(flags['strict']);
  const quiet = Boolean(flags['quiet']);
  const includeProcessEnv = Boolean(flags['process-env']);

  const envPath = path.resolve(cwd, envRel);
  const rawEnv: Record<string, string> = {};

  if (fs.existsSync(envPath)) {
    const parsed = parseEnvFile(envPath);
    for (const warn of parsed.warnings) {
      if (!quiet) {
        console.warn(
          `${colors.yellow('warn')} ${colors.gray(`[${envRel}:${warn.line}]`)} ${warn.message}`
        );
      }
    }
    Object.assign(rawEnv, parsed.values);
  } else if (!includeProcessEnv) {
    console.error(`${colors.red('error')} Environment file not found: ${envPath}`);
    return 1;
  }

  if (includeProcessEnv) {
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined && !Object.prototype.hasOwnProperty.call(rawEnv, k)) {
        rawEnv[k] = v;
      }
    }
  }

  const loaded = await loadSchema(schemaRel, cwd);
  const result = validateEnv(rawEnv, loaded.schema, { strict });

  if (result.warnings.length > 0 && !quiet) {
    for (const warning of result.warnings) {
      const label = strict ? colors.red('error') : colors.yellow('warn');
      console.warn(`${label} ${colors.bold(warning.key)}: ${warning.message}`);
    }
  }

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      console.error(`${colors.red('error')} ${colors.bold(err.key)}: ${err.message}`);
    }
  }

  if (!result.valid) {
    const totalIssues = result.errors.length + (strict ? result.warnings.length : 0);
    console.error(
      `\n${colors.red('✖')} Validation failed with ${totalIssues} issue${totalIssues === 1 ? '' : 's'}.`
    );
    return 1;
  }

  if (!quiet) {
    const checkedCount = Object.keys(loaded.schema).length;
    const warnSuffix =
      result.warnings.length > 0
        ? colors.yellow(` (${result.warnings.length} unused warning${result.warnings.length === 1 ? '' : 's'})`)
        : '';
    console.log(
      `${colors.green('✔')} Validated ${checkedCount} environment variable${checkedCount === 1 ? '' : 's'} against ${path.relative(cwd, loaded.sourcePath) || path.basename(loaded.sourcePath)}${warnSuffix}.`
    );
  }

  return 0;
}

async function handleInit(flags: Record<string, string | boolean>, cwd: string): Promise<number> {
  const explicitFrom = getStringFlag(flags, 'from');
  const outRel = getStringFlag(flags, 'out') ?? '.envguard.json';
  const force = Boolean(flags['force']);

  let sourcePath: string;
  if (explicitFrom) {
    sourcePath = path.resolve(cwd, explicitFrom);
  } else {
    const examplePath = path.resolve(cwd, '.env.example');
    const envPath = path.resolve(cwd, '.env');
    if (fs.existsSync(examplePath)) {
      sourcePath = examplePath;
    } else if (fs.existsSync(envPath)) {
      sourcePath = envPath;
    } else {
      console.error(
        `${colors.red('error')} No ".env.example" or ".env" found in ${cwd}. Pass --from <path>.`
      );
      return 1;
    }
  }

  if (!fs.existsSync(sourcePath)) {
    console.error(`${colors.red('error')} Source file not found: ${sourcePath}`);
    return 1;
  }

  const outPath = path.resolve(cwd, outRel);
  if (fs.existsSync(outPath) && !force) {
    console.error(
      `${colors.red('error')} Output file already exists: ${outPath}. Use --force to overwrite.`
    );
    return 1;
  }

  const parsed = parseEnvFile(sourcePath);
  const schema = generateSchemaFromEnv(parsed);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(schema, null, 2) + '\n', 'utf8');

  const count = Object.keys(schema).length;
  console.log(
    `${colors.green('✔')} Generated ${path.relative(cwd, outPath) || outRel} with ${count} variable${count === 1 ? '' : 's'} from ${path.relative(cwd, sourcePath) || path.basename(sourcePath)}.`
  );
  return 0;
}

async function handleTypes(flags: Record<string, string | boolean>, cwd: string): Promise<number> {
  const schemaRel = getStringFlag(flags, 'schema', 'example');
  const outRel = getStringFlag(flags, 'out') ?? 'env.d.ts';

  const loaded = await loadSchema(schemaRel, cwd);
  const dts = generateEnvTypes(loaded.schema);

  const outPath = path.resolve(cwd, outRel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, dts, 'utf8');

  const count = Object.keys(loaded.schema).length;
  console.log(
    `${colors.green('✔')} Generated ${path.relative(cwd, outPath) || outRel} with ${count} typed variable${count === 1 ? '' : 's'}.`
  );
  return 0;
}

export async function runCli(argv: string[], cwd: string = process.cwd()): Promise<number> {
  let parsed: ParsedArgs;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    console.error(`${colors.red('error')} ${(err as Error).message}`);
    return 1;
  }

  if (parsed.flags['version']) {
    console.log(VERSION);
    return 0;
  }

  if (parsed.flags['help'] || !parsed.command) {
    printHelp();
    return 0;
  }

  try {
    switch (parsed.command) {
      case 'check':
        return await handleCheck(parsed.flags, cwd);
      case 'init':
        return await handleInit(parsed.flags, cwd);
      case 'types':
        return await handleTypes(parsed.flags, cwd);
      default:
        console.error(`${colors.red('error')} Unknown command "${parsed.command}".`);
        printHelp();
        return 1;
    }
  } catch (err) {
    console.error(`${colors.red('error')} ${(err as Error).message}`);
    return 1;
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;

if (isDirectExecution) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
