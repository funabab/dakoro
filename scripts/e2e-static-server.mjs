// Serves the production build much as Firebase Hosting does: an existing file
// wins and a route without an extension falls back to the SPA shell. One
// difference is deliberate: Hosting also rewrites a missing path that has an
// extension to the shell, while this server answers 404, so a broken chunk
// fails the page instead of loading HTML as JavaScript. Used by scripts/e2e-server.mjs in CI, where the tests
// run against `pnpm build` output instead of the Vite dev server.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
  [".wasm", "application/wasm"],
]);

async function existingFile(root, pathname) {
  const candidate = resolve(root, `.${pathname}`);
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;
  try {
    const details = await stat(candidate);
    if (details.isDirectory()) {
      const index = join(candidate, "index.html");
      return (await stat(index)).isFile() ? index : null;
    }
    return details.isFile() ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Starts the static server and resolves once it is listening.
 * @param {{ host: string, port: number, root?: string }} options
 */
export async function startE2eStaticServer({ host, port, root = resolve("dist/client") }) {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", `http://${host}`);
      const pathname = decodeURIComponent(url.pathname);
      const file =
        (await existingFile(root, pathname)) ??
        // Firebase Hosting rewrites every route to the shell; assets keep a
        // 404 so a missing file is not mistaken for a page.
        (extname(pathname) ? null : join(root, "_shell.html"));
      if (!file) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }
      response.writeHead(200, {
        "Content-Type": types.get(extname(file)) ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      if (request.method === "HEAD") {
        response.end();
        return;
      }
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Internal error");
    }
  });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolveListen);
  });
  return {
    server,
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  };
}
