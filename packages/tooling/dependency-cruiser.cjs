// Dependency rules from docs/architecture/adapters.md §7. Enforced in CI.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-modules-no-plugins',
      comment: 'Only apps/*/src/composition/ may import plugins (Principle 3).',
      severity: 'error',
      from: { path: '^apps/[^/]+/src/(?!composition/)' },
      to: { path: '^plugins/' },
    },
    {
      name: 'packages-no-apps-or-plugins',
      comment: 'Shared packages never depend on apps or plugins.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^(apps|plugins)/' },
    },
    {
      name: 'plugins-only-kit-and-contracts',
      comment:
        'Plugin source may import only adapter-kit, contracts and its vendor SDK. Tests may also use test-kit.',
      severity: 'error',
      from: { path: '^plugins/([^/]+)/src/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(apps/|packages/(?!adapter-kit|contracts)|plugins/(?!$1/))' },
    },
    {
      name: 'plugin-tests-no-apps-or-other-plugins',
      severity: 'error',
      from: { path: '^plugins/([^/]+)/' },
      to: { path: '^(apps/|plugins/(?!$1/))' },
    },
    {
      name: 'clients-only-contracts',
      comment: 'Web and mobile may import only contracts and the generated API client.',
      severity: 'error',
      from: { path: '^apps/(web|mobile)/' },
      to: { path: '^(plugins/|apps/(?!web|mobile)|packages/(?!contracts|api-client))' },
    },
    {
      name: 'no-unresolvable',
      comment: "An import that can't be resolved can't be checked, so it fails the build.",
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-circular',
      comment: 'Type-only cycles (like a generated route tree typing its router) are allowed.',
      severity: 'error',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|node_modules|generated)/' },
    tsPreCompilationDeps: true,
    // The web app's "@/..." imports resolve through its tsconfig paths (no other package uses one).
    tsConfig: { fileName: 'apps/web/tsconfig.json' },
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['development', 'import', 'types', 'default'],
    },
  },
};
