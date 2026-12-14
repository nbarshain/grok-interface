// The Vite dev server's port, for Vite, Electron, `npm run dev` and the Spotlight launcher. Deliberately not Vite's
// default 5173, which other dev servers and containers often hold. RENDERER_PORT overrides it.
module.exports = Number(process.env.RENDERER_PORT) || 5317;
