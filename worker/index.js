// Worker du site Les Piafs des Collines. Le site public est servi tel quel depuis site/ (assets statiques) :
// le Worker ne passe en premier que pour le board, /board et /board/*, et porte son API sous /board/api/,
// et pour les carnets de recettes : API /recettes-sergio/api/* et /recettes-mayelle/api/*, page /recettes-mayelle/,
// et renvoi des anciennes adresses /recettes/ et /manou/ (raccourcis déjà installés) vers les nouvelles.

import { api } from "./board.js";
import { recettesApi } from "./recettes.js";

// Le board ne doit jamais apparaître dans Google.
function sansIndex(r) {
  const h = new Headers(r.headers);
  h.set("x-robots-tag", "noindex, nofollow");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

async function pageManou(request, env) {
  const r = await env.ASSETS.fetch(new Request(new URL("/recettes-sergio/", request.url), request));
  if (!r.ok) return r;
  const html = (await r.text())
    .replace('<html lang="fr">', '<html lang="fr" data-carnet="manou">')
    .replaceAll("Les recettes de Sergio", "Les recettes de Mayelle")
    .replace('name="apple-mobile-web-app-title" content="Sergio"', 'name="apple-mobile-web-app-title" content="Mayelle"');
  const h = new Headers(r.headers);
  h.set("x-robots-tag", "noindex, nofollow, noimageindex");
  h.delete("content-length"); h.delete("etag");
  return new Response(html, { status: 200, headers: h });
}

export default {
  async fetch(request, env) {
    const p = new URL(request.url).pathname;
    if (p.startsWith("/recettes-sergio/api/")) return recettesApi(request, env, p.slice(21));
    if (p.startsWith("/recettes-mayelle/api/")) return recettesApi(request, env, p.slice(22), "manou");
    // Anciennes adresses : l'API répond encore (page restée ouverte), le reste renvoie à la nouvelle adresse, requête comprise.
    if (p.startsWith("/recettes/api/")) return recettesApi(request, env, p.slice(14));
    if (p.startsWith("/manou/api/")) return recettesApi(request, env, p.slice(11), "manou");
    const ancien = p.match(/^\/(recettes|manou)(\/.*)?$/);
    if (ancien) {
      const u = new URL(request.url);
      u.pathname = (ancien[1] === "recettes" ? "/recettes-sergio" : "/recettes-mayelle") + (ancien[2] || "/");
      return Response.redirect(u.toString(), 301);
    }
    // Carnet de Mayelle : la page du carnet de Sergio, à son nom (titre, icône, couleur violette posée par data-carnet).
    if (p === "/recettes-mayelle") return Response.redirect(new URL("/recettes-mayelle/", request.url), 301);
    if (p === "/recettes-mayelle/") return pageManou(request, env);
    if (p.startsWith("/board/api/")) return api(request, env, p.slice(11));
    if (p === "/board" || p.startsWith("/board/")) return sansIndex(await env.ASSETS.fetch(request));
    return env.ASSETS.fetch(request);
  },
};
