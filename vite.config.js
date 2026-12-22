import { makeApi } from "./analyst-api.js";
try {
  process.loadEnvFile(".env");
} catch {
  /* No .env: the API uses local Ollama. */
}
const mount = (server) => {
  const api = makeApi();
  server.middlewares.use((req, res, next) => api(req, res, next));
};
export default {
  worker: { format: "es" },
  plugins: [
    { name: "api", configureServer: mount, configurePreviewServer: mount },
  ],
};
