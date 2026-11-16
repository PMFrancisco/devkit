// Registro de herramientas: nombre → descripción (lo usa `devkit list`).
// Mantener en sincronía con python/src/devkit/tools.py (lo comprueban los tests).
export const TOOLS: Record<string, string> = {
  devkit: 'gestiona esta colección de herramientas',
  pullall: 'fetch + fast-forward de todas las ramas de todos los repos',
};
