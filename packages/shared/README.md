# Shared TypeScript

The pure rules that both the worker and the desktop app import: the injected
`Clock`, the domain types, and - once it is written - the cadence, activation,
completion gating and early-reward maths.

No Electron, no SQL, and no `Date.now()`. If you need the time, ask the
clock.

Declare it as a workspace dependency of each consumer, and pnpm builds it
first:

```json
"dependencies": {
  "@weft/shared": "workspace:*"
}
```

It ships TypeScript source, so there is no emit step - the consumer's
bundler compiles it. The `build` script is a compile check.
