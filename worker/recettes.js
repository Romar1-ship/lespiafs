// API du carnet « Les recettes de Serge » (/recettes/api/). Stocke, par recette, la note (0 à 3 étoiles),
// un commentaire et l'état « retirée » (une recette retirée se remet d'un geste : rien n'est effacé).
// Tout tient dans une seule clé du KV RECETTES, « avis » : { "<id>": { note, commentaire, retiree, maj } }.

const ENTETES = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
};
const rep = (corps, status = 200) => new Response(JSON.stringify(corps), { status, headers: ENTETES });

async function lire(env) {
  return (await env.RECETTES.get("avis", "json")) || {};
}

export async function recettesApi(request, env, chemin) {
  if (!env.RECETTES) return rep({ erreur: "stockage non branché" }, 503);

  if (chemin === "avis" && request.method === "GET") return rep(await lire(env));

  const m = chemin.match(/^avis\/([a-z0-9-]{1,80})$/);
  if (m && request.method === "POST") {
    let d;
    try { d = await request.json(); } catch { return rep({ erreur: "requête illisible" }, 400); }
    const tous = await lire(env);
    const a = tous[m[1]] || { note: 0, commentaire: "", retiree: false };
    if ("note" in d) {
      const n = Number(d.note);
      if (!Number.isInteger(n) || n < 0 || n > 3) return rep({ erreur: "note de 0 à 3" }, 400);
      a.note = n;
    }
    if ("commentaire" in d) a.commentaire = String(d.commentaire).slice(0, 2000);
    if ("retiree" in d) a.retiree = !!d.retiree;
    a.maj = new Date().toISOString();
    tous[m[1]] = a;
    await env.RECETTES.put("avis", JSON.stringify(tous));
    return rep(a);
  }
  return rep({ erreur: "inconnu" }, 404);
}
