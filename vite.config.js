import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

function localVercelApiPlugin() {
  return {
    name: 'local-vercel-api-dev-middleware',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      const mergedEnv = { ...env, ...process.env };

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        if (req.method !== 'POST' || (pathname !== '/api/generate-project' && pathname !== '/api/contact')) {
          return next();
        }

        try {
          const chunks = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          }
          const rawBody = Buffer.concat(chunks);

          const protocol = req.socket?.encrypted ? 'https' : 'http';
          const host = req.headers.host || 'localhost:5173';
          const webRequest = new Request(`${protocol}://${host}${req.url}`, {
            method: req.method,
            headers: req.headers,
            body: rawBody.length > 0 ? rawBody : undefined,
          });

          let webResponse;
          if (pathname === '/api/generate-project') {
            const { handleGenerateProjectRequest } = await server.ssrLoadModule('/api/generate-project.js');
            webResponse = await handleGenerateProjectRequest(webRequest, { env: mergedEnv });
          } else {
            const { handleContactRequest } = await server.ssrLoadModule('/api/contact.js');
            webResponse = await handleContactRequest(webRequest, { env: mergedEnv });
          }

          res.statusCode = webResponse.status;
          webResponse.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const responseBuffer = Buffer.from(await webResponse.arrayBuffer());
          res.end(responseBuffer);
        } catch (err) {
          console.error(`Local API middleware error (${pathname}):`, err?.message || err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: 'Local API handler encountered an unexpected error.' }));
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localVercelApiPlugin()],
});
