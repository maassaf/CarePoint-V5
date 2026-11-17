# API build and development workflow

The API uses TypeScript directly rather than the vulnerable `@nestjs/cli` transitive toolchain.

## Release build

```sh
npm run build --workspace @carepoint/api
```

This executes `tsc --project tsconfig.json`. The repository's existing `tsconfig.json` specifies the source root, output directory, decorators and metadata emission. A private, SHA-256-verified comparison against the Nest CLI build of candidate `f3c91943` confirmed that **all 395 generated JavaScript files were byte-identical**. Build artifacts and clinical data remain separate from this branch.

## Development watch

```sh
npm run dev --workspace @carepoint/api
```

Node.js 22 or later and the existing `typescript` development dependency are required. `scripts/dev-watch.mjs` performs an initial TypeScript build, starts `tsc --watch` and restarts `dist/main.js` using Node's built-in `--watch`. It handles termination signals and terminates both subprocess groups. Run `node services/api/scripts/dev-watch.mjs --selftest` to verify the watcher prerequisites without starting a server.

## Security gates

After updating dependencies, run the repository's CI contract suite, a clean installation, and `npm audit --audit-level=high`. Do not suppress advisories, skip authentication and authorization tests, alter protected branches, or promote a release without independent review. Configurations and credentials are provisioned separately; do not commit `.env` files.
