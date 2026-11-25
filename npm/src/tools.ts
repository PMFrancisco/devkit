// Registro de herramientas: nombre → descripción (lo usa `devkit list`).
// Mantener en sincronía con python/src/devkit/tools.py (lo comprueban los tests).
export const TOOLS: Record<string, string> = {
  devkit: 'gestiona esta colección de herramientas',
  statusall: 'estado de todos los repos: cambios y ramas por subir o bajar',
  pullall: 'fetch + fast-forward de todas las ramas de todos los repos',
  pushall: 'push de las ramas que van por delante del remoto',
  pruneall: 'borra las ramas cuyo remoto ya no existe, si es seguro',
  switchall: 'cambia todos los repos a una rama (o a la de por defecto)',
  cleanall: 'borra dependencias y cachés (node_modules, .venv…) que git ignora',
};
