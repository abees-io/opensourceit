import fs from 'node:fs';
import type { EnvSchema, EnvValueType, EnvVarRule, ParsedEnv, ParseWarning } from './types.js';

const KEY_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

function stripBom(input: string): string {
  return input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
}

function unescapeDoubleQuoted(value: string): string {
  return value.replace(/\\([nrt"\\])/g, (_match, ch: string) => {
    switch (ch) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case '"':
        return '"';
      case '\\':
        return '\\';
      default:
        return ch;
    }
  });
}

function stripInlineCommentUnquoted(raw: string): { value: string; comment?: string } {
  const trimmedStart = raw.trimStart();
  if (trimmedStart.startsWith('#')) {
    return { value: '', comment: trimmedStart.slice(1).trim() };
  }

  for (let i = 0; i < trimmedStart.length; i++) {
    if (trimmedStart[i] === '#' && i > 0 && /\s/.test(trimmedStart[i - 1]!)) {
      return {
        value: trimmedStart.slice(0, i).trimEnd(),
        comment: trimmedStart.slice(i + 1).trim(),
      };
    }
  }

  return { value: trimmedStart.trimEnd() };
}

interface QuotedParseResult {
  value: string;
  endIndex: number;
  inlineComment?: string;
  unterminated: boolean;
}

function parseQuotedValue(
  content: string,
  startIndex: number,
  quote: '"' | "'" | '`'
): QuotedParseResult {
  let i = startIndex + 1;
  let value = '';
  let closed = false;

  while (i < content.length) {
    const ch = content[i]!;

    if (quote === '"' && ch === '\\' && i + 1 < content.length) {
      value += ch + content[i + 1]!;
      i += 2;
      continue;
    }

    if (ch === quote) {
      closed = true;
      i += 1;
      break;
    }

    value += ch;
    i += 1;
  }

  if (!closed) {
    return {
      value: quote === '"' ? unescapeDoubleQuoted(value) : value,
      endIndex: content.length,
      unterminated: true,
    };
  }

  // Consume rest of the line after closing quote (ignoring whitespace and optional # comment)
  let rest = '';
  while (i < content.length && content[i] !== '\n') {
    if (content[i] !== '\r') {
      rest += content[i];
    }
    i += 1;
  }

  const trimmedRest = rest.trim();
  let inlineComment: string | undefined;
  if (trimmedRest.startsWith('#')) {
    inlineComment = trimmedRest.slice(1).trim();
  }

  return {
    value: quote === '"' ? unescapeDoubleQuoted(value) : value,
    endIndex: i,
    inlineComment,
    unterminated: false,
  };
}

/**
 * Parses `.env` or `.env.example` file content into key-value pairs, line numbers,
 * comments, and non-fatal parse warnings.
 */
export function parseEnv(rawContent: string): ParsedEnv {
  const content = stripBom(rawContent);
  const values: Record<string, string> = {};
  const lines: Record<string, number> = {};
  const comments: Record<string, string> = {};
  const warnings: ParseWarning[] = [];

  let i = 0;
  let lineNum = 1;
  let pendingComments: string[] = [];

  while (i < content.length) {
    const lineStart = i;
    let lineEnd = content.indexOf('\n', i);
    if (lineEnd === -1) {
      lineEnd = content.length;
    }

    const rawLine = content.slice(lineStart, lineEnd).replace(/\r$/, '');
    const trimmed = rawLine.trim();

    if (trimmed === '') {
      pendingComments = [];
      i = lineEnd + 1;
      lineNum += 1;
      continue;
    }

    if (trimmed.startsWith('#')) {
      pendingComments.push(trimmed.slice(1).trim());
      i = lineEnd + 1;
      lineNum += 1;
      continue;
    }

    const eqIndex = rawLine.indexOf('=');
    if (eqIndex === -1) {
      warnings.push({
        line: lineNum,
        message: 'Missing "=" separator',
        raw: rawLine,
      });
      pendingComments = [];
      i = lineEnd + 1;
      lineNum += 1;
      continue;
    }

    let keyPart = rawLine.slice(0, eqIndex).trim();
    if (keyPart.startsWith('export ')) {
      keyPart = keyPart.slice('export '.length).trim();
    }

    if (!KEY_REGEX.test(keyPart)) {
      warnings.push({
        line: lineNum,
        message: `Invalid environment variable name "${keyPart}"`,
        raw: rawLine,
      });
      pendingComments = [];
      i = lineEnd + 1;
      lineNum += 1;
      continue;
    }

    const afterEqOffset = lineStart + eqIndex + 1;
    let valueStart = afterEqOffset;
    while (
      valueStart < content.length &&
      (content[valueStart] === ' ' || content[valueStart] === '\t')
    ) {
      valueStart += 1;
    }

    const firstChar = valueStart < content.length ? content[valueStart] : undefined;
    let parsedValue = '';
    let inlineComment: string | undefined;

    if (firstChar === '"' || firstChar === "'" || firstChar === '`') {
      const quoted = parseQuotedValue(content, valueStart, firstChar);
      parsedValue = quoted.value;
      inlineComment = quoted.inlineComment;

      if (quoted.unterminated) {
        warnings.push({
          line: lineNum,
          message: `Unterminated ${firstChar} quote for "${keyPart}"`,
          raw: rawLine,
        });
      }

      // Count newlines consumed inside multiline quoted value
      const consumedSlice = content.slice(lineStart, quoted.endIndex);
      const newlinesInValue = (consumedSlice.match(/\n/g) ?? []).length;
      lineNum += newlinesInValue + 1;
      i = quoted.endIndex + 1;
    } else {
      const rawValue = rawLine.slice(eqIndex + 1);
      const stripped = stripInlineCommentUnquoted(rawValue);
      parsedValue = stripped.value;
      inlineComment = stripped.comment;
      i = lineEnd + 1;
      lineNum += 1;
    }

    values[keyPart] = parsedValue;
    lines[keyPart] = lineNum - 1;

    const combinedComment = [
      ...pendingComments,
      ...(inlineComment ? [inlineComment] : []),
    ]
      .filter(Boolean)
      .join(' ');

    if (combinedComment) {
      comments[keyPart] = combinedComment;
    }

    pendingComments = [];
  }

  return { values, lines, comments, warnings };
}

/**
 * Reads and parses a `.env` or `.env.example` file from disk.
 */
export function parseEnvFile(filePath: string): ParsedEnv {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Environment file not found: ${filePath}`);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  return parseEnv(content);
}

function inferTypeFromExample(key: string, value: string, comment?: string): EnvVarRule {
  const rule: EnvVarRule = {
    type: 'string',
    required: true,
  };

  if (comment) {
    // Check for @optional annotation
    if (/@optional\b/i.test(comment) || /\boptional\b/i.test(comment)) {
      rule.required = false;
    }

    // Check for @type enum(a,b,c) or @type url|port|number|boolean|string
    const enumMatch = /@type\s+enum\(([^)]+)\)/i.exec(comment);
    if (enumMatch && enumMatch[1]) {
      rule.type = 'enum';
      rule.values = enumMatch[1]
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
    } else {
      const typeMatch = /@type\s+(string|number|boolean|url|port)\b/i.exec(comment);
      if (typeMatch && typeMatch[1]) {
        rule.type = typeMatch[1].toLowerCase() as EnvValueType;
      }
    }

    const cleanedDescription = comment
      .replace(/@optional\b/gi, '')
      .replace(/@type\s+enum\([^)]+\)/gi, '')
      .replace(/@type\s+(string|number|boolean|url|port)\b/gi, '')
      .trim();

    if (cleanedDescription) {
      rule.description = cleanedDescription;
    }
  }

  // If type was not explicitly annotated via @type, infer from value/key
  if (!comment || !/@type\b/i.test(comment)) {
    const trimmed = value.trim();
    if (trimmed !== '') {
      if (/^(true|false)$/i.test(trimmed)) {
        rule.type = 'boolean';
      } else if (/^\d+$/.test(trimmed)) {
        const num = Number(trimmed);
        if (
          Number.isInteger(num) &&
          num >= 1 &&
          num <= 65535 &&
          /PORT/i.test(key)
        ) {
          rule.type = 'port';
        } else {
          rule.type = 'number';
        }
      } else if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        rule.type = 'number';
      } else if (/^[a-z][a-z0-9+.-]*:\/\/.+/i.test(trimmed)) {
        try {
          new URL(trimmed);
          rule.type = 'url';
        } catch {
          rule.type = 'string';
        }
      }
    } else if (/PORT$/i.test(key)) {
      rule.type = 'port';
    } else if (/URL$/i.test(key)) {
      rule.type = 'url';
    }
  }

  return rule;
}

/**
 * Converts `.env.example` content into an `EnvSchema` by inferring variable types,
 * optionality, and descriptions from values and comments.
 */
export function parseExampleToSchema(content: string): EnvSchema {
  const parsed = parseEnv(content);
  const schema: EnvSchema = {};

  for (const [key, value] of Object.entries(parsed.values)) {
    schema[key] = inferTypeFromExample(key, value, parsed.comments[key]);
  }

  return schema;
}
