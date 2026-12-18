# Contributing to envguard

Thank you for your interest in contributing to **envguard**!

## Principles

- **Zero runtime dependencies**: `envguard` must only use built-in Node.js modules (`node:*`) at runtime.
- **Strict TypeScript**: All code must compile cleanly with `strict: true`.
- **Tested**: New features and bug fixes must include unit tests in `tests/` using `node:test`.

## Development Setup

```bash
npm install
npm run typecheck
npm run build
npm test
```

## Submitting a Pull Request

1. Fork the repository and create a branch from `main`.
2. Make your changes with clear, focused commits.
3. Ensure `npm run typecheck`, `npm run build`, and `npm test` all pass.
4. Open a pull request describing the change and why it is needed.
