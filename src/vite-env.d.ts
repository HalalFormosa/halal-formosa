/// <reference types="vite/client" />
declare module 'praytime';

// scripts/vite-plugin-split-locales.ts
declare module 'virtual:locale/en.launch.json' {
    const messages: Record<string, unknown>
    export default messages
}
declare module 'virtual:locale/loaders' {
    type Loader = () => Promise<{ default: Record<string, unknown> }>
    export const launchLoaders: Record<string, Loader>
    export const laterLoaders: Record<string, Loader>
}
