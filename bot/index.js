// Launcher: the egg can only start a .js file, so this registers the tsx loader
// and hands over to the TypeScript entry point. There is no build step.
import { register } from 'tsx/esm/api';

register();
await import('./src/index.ts');
