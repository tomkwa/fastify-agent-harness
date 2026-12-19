const { modules } = require('./tools/architecture/modules.json');

function deny(name, from, to, comment) {
  return { name, severity: 'error', from: { path: from }, to, comment };
}

module.exports = {
  forbidden: [
    deny(
      'ARCH-003-file-cycle',
      '^(packages|apps)/',
      { circular: true },
      'Break the cycle. Extract an internal contract or inject the dependency.',
    ),
    deny(
      'ARCH-004-unresolved',
      '^(packages|apps)/',
      { couldNotResolve: true },
      'Check the package exports and workspace dependencies. Run pnpm install.',
    ),
    deny(
      'ARCH-001-private',
      '^packages/([^/]+)/',
      {
        path: '^packages/',
        pathNot: ['^packages/$1/', String.raw`^packages/[^/]+/src/index\.ts$`],
      },
      'Use the target @app/<module> facade. Never import another module’s repository.',
    ),
    deny(
      'ARCH-001-app-private',
      '^apps/',
      { path: '^packages/', pathNot: String.raw`^packages/[^/]+/src/index\.ts$` },
      'Compose modules via their public package names.',
    ),
    deny(
      'ARCH-005-domain',
      '/src/(domain|contracts)/',
      {
        path: '/src/(application|infrastructure)/',
      },
      'Move I/O out of domain and contracts. Invert the dependency via a port.',
    ),
    deny(
      'ARCH-006-application',
      '/src/application/',
      { path: '/src/infrastructure/' },
      'Inject an interface or function. Instantiate the adapter in the factory.',
    ),
    ...Object.entries(modules).map(([name, value]) =>
      deny(
        'ARCH-002-allowed-' + name,
        '^packages/' + name + '/',
        { path: '^packages/', pathNot: '^packages/(' + [name, ...value.dependsOn].join('|') + ')/' },
        'Use the existing application orchestrator or move coordination into the app.',
      ),
    ),
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: '(^|/)node_modules/' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['harness-source', 'node', 'import', 'default'],
      mainFields: ['main'],
    },
  },
};
