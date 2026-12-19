# WEFT CI/CD

CI validates workflow files on branch pushes and pull requests. Require the verify check in main's branch rules to block failing merges.

Use Node 22.19+ and pnpm 11.25.0. Each package in apps/api, apps/desktop or packages/shared becomes active when its package.json appears. Include lint, typecheck, test and build scripts, run pnpm install at the root and commit pnpm-lock.yaml. CI installs with a frozen lockfile and builds shared first.

## Worker

Follow apps/api/README.md. Create the D1 database and set its ID in Wrangler. Test locally with pnpm exec wrangler d1 migrations apply DB --local from apps/api. Keep migrations compatible with the previous Worker because code rollback leaves the schema in place.

Restrict the production environment to main. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers Scripts Edit and D1 Edit for the target account) as environment secrets and WORKER_HEALTH_URL as the full HTTPS health endpoint variable. Keep runtime secrets in Cloudflare. Set the repository variable DEPLOY_WORKER to true last. Run Deploy Worker manually on main for the first deployment. Subsequent API, shared or dependency changes on main trigger it automatically. Check the health endpoint and logs after any failure.

## Desktop

Follow apps/desktop/README.md. Test packaging locally before pushing a matching version tag such as v1.0.0 on a reviewed main commit. Both installers must build before publication to GitHub Releases. Signing is not configured. Protect version tags and configure signing before public distribution.
