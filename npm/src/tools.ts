// Tool registry: name → description (used by `devkit list`).
// Keep in sync with python/src/devkit/tools.py (checked by the tests).
export const TOOLS: Record<string, string> = {
  devkit: 'manages this collection of tools',
  statusall: 'status of every repo: changes and branches to push or pull',
  pullall: 'fetch + fast-forward every branch of every repo',
  pushall: 'push branches that are ahead of their remote',
  pruneall: 'delete branches whose remote is gone, when it is safe',
  switchall: 'switch every repo to a branch (or to its default branch)',
  cleanall: 'delete git-ignored dependencies and caches (node_modules, .venv…)',
};
