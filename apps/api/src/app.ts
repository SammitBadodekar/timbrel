import { createApp, createImporter } from "./app-factory";
import { createProductionDeps } from "./production";
export { createApp, createImporter, type Dependencies } from "./app-factory";
export const runtime = createProductionDeps();
export const importer = createImporter(runtime.deps);
export const app = createApp(runtime.deps, importer);
export type App = typeof app;
