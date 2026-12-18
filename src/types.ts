export type EnvValueType = 'string' | 'number' | 'boolean' | 'url' | 'port' | 'enum';

export interface EnvVarRule {
  type?: EnvValueType;
  required?: boolean;
  default?: string | number | boolean;
  values?: readonly string[];
  pattern?: string | RegExp;
  description?: string;
  allowEmpty?: boolean;
}

export type EnvSchema = Record<string, EnvVarRule>;

export interface ParseWarning {
  line: number;
  message: string;
  raw: string;
}

export interface ParsedEnv {
  values: Record<string, string>;
  lines: Record<string, number>;
  comments: Record<string, string>;
  warnings: ParseWarning[];
}

export type ValidationErrorCode =
  | 'MISSING_REQUIRED'
  | 'EMPTY_VALUE'
  | 'INVALID_TYPE'
  | 'INVALID_ENUM'
  | 'PATTERN_MISMATCH';

export interface ValidationErrorItem {
  key: string;
  code: ValidationErrorCode;
  message: string;
  expected?: string;
  actual?: string;
}

export type ValidationWarningCode = 'UNUSED_KEY';

export interface ValidationWarningItem {
  key: string;
  code: ValidationWarningCode;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  env: Record<string, string | number | boolean>;
  raw: Record<string, string>;
  errors: ValidationErrorItem[];
  warnings: ValidationWarningItem[];
}

export interface ValidateOptions {
  /** Treat unused keys in .env as validation errors instead of warnings. */
  strict?: boolean;
}

export interface LoadEnvOptions {
  /** Path to the .env file. Defaults to ".env" in cwd. */
  envPath?: string;
  /** Path to a .envguard.json, .js/.ts schema, or .env.example file. */
  schemaPath?: string;
  /** Inline schema object (takes precedence over schemaPath). */
  schema?: EnvSchema;
  /** Working directory for resolving relative paths. Defaults to process.cwd(). */
  cwd?: string;
  /** Populate process.env with validated values. Defaults to false. */
  populateProcessEnv?: boolean;
  /** Override existing keys in process.env when populateProcessEnv is true. Defaults to false. */
  overrideProcessEnv?: boolean;
  /** Throw an Error if validation fails. Defaults to false. */
  throwOnError?: boolean;
  /** Treat unused keys as errors. Defaults to false. */
  strict?: boolean;
  /** Merge process.env on top of .env file values before validating. Defaults to false. */
  includeProcessEnv?: boolean;
}

export interface GenerateTypesOptions {
  /** Optional header comment. */
  header?: string;
}
