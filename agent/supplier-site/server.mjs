import { createServer } from "node:http";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "./catalog.mjs";
import { renderPage } from "./pages.mjs";

const publicDirectory = new URL("./public/", import.meta.url);
const applicationFile = fileURLToPath(import.meta.url);
export const layoutRecoveryFlag = new URL("../.eve/supplier-catalog-layout-test", import.meta.url);
const contentTypes = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  webp: "image/webp",
};

export async function createSupplierServer() {
  const catalog = await loadCatalog();
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }

    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const asset = path.match(
        /^\/(styles\.css|quote\.js|images\/[a-z-]+\.webp)$/,
      );
      if (asset) {
        const type = contentTypes[asset[1].split(".").at(-1)];
        const content = await readFile(new URL(asset[1], publicDirectory));
        respond(response, request.method, 200, type, content);
        return;
      }

      const changedLayout = await access(layoutRecoveryFlag).then(() => true, (error) => {
        if (error.code === "ENOENT") return false;
        throw error;
      });
      const page = renderPage(path, url.searchParams, catalog, changedLayout);
      respond(
        response,
        request.method,
        page.status,
        "text/html; charset=utf-8",
        page.html,
        {
          "Cache-Control": "no-store",
          "X-Botanix-Catalog-Layout": changedLayout ? "changed" : "original",
        },
      );
    } catch (error) {
      if (error.code === "ENOENT") {
        respond(
          response,
          request.method,
          404,
          "text/plain; charset=utf-8",
          "Not found",
        );
        return;
      }
      console.error(error);
      respond(
        response,
        request.method,
        500,
        "text/plain; charset=utf-8",
        "Request failed",
      );
    }
  });
}

function respond(response, method, status, type, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": type,
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  response.end(method === "HEAD" ? undefined : body);
}

if (process.argv[1] && resolve(process.argv[1]) === applicationFile) {
  const server = await createSupplierServer();
  server.listen(4173, "127.0.0.1", () => {
    console.log("Botanical Supplier Hub available at http://127.0.0.1:4173");
  });
}
