import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { loadEnv } from "vite";
import { handleApiRequest } from "../server/router.ts";

async function readNodeBody(
  req: IncomingMessage,
): Promise<Uint8Array | undefined> {
  if (req.method === "GET" || req.method === "HEAD") {
    return undefined;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return chunks.length > 0 ? new Uint8Array(Buffer.concat(chunks)) : undefined;
}

export function viteApiPlugin(): Plugin {
  return {
    name: "crm-edu-local-api",
    configResolved(config) {
      // Load all .env variables (including non-VITE_ vars like DATABASE_URL & AUTH_SECRET)
      const env = loadEnv(config.mode, config.root, "");
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
    },
    configureServer(server) {
      server.middlewares.use(
        async (req: IncomingMessage, res: ServerResponse, next) => {
          if (!req.url || !req.url.startsWith("/api")) {
            return next();
          }

          try {
            const origin = `http://${req.headers.host || "localhost:5173"}`;
            const headers = new Headers();
            for (const [key, val] of Object.entries(req.headers)) {
              if (Array.isArray(val)) {
                val.forEach((v) => headers.append(key, v));
              } else if (val !== undefined) {
                headers.set(key, val);
              }
            }

            const body = await readNodeBody(req);
            const webReq = new Request(`${origin}${req.url}`, {
              method: req.method || "GET",
              headers,
              body: body ? Buffer.from(body) : undefined,
            });

            const webRes = await handleApiRequest(webReq);

            res.statusCode = webRes.status;
            const setCookies =
              typeof webRes.headers.getSetCookie === "function"
                ? webRes.headers.getSetCookie()
                : [];
            webRes.headers.forEach((value, key) => {
              if (key.toLowerCase() !== "set-cookie") {
                res.setHeader(key, value);
              }
            });
            if (setCookies.length > 0) {
              res.setHeader("Set-Cookie", setCookies);
            }

            const buf = Buffer.from(await webRes.arrayBuffer());
            res.end(buf);
          } catch (err) {
            console.error("[viteApiPlugin]", err);
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ message: "Local API middleware error" }));
          }
        },
      );
    },
  };
}
