// API des carnets « Les recettes de Sergio » (/recettes-sergio/api/) et « Les recettes de Mayelle » (/recettes-mayelle/api/).
// 1. Avis : par recette, la note (0 à 3 étoiles), un commentaire et l'état « retirée » (une recette retirée se remet
//    d'un geste : rien n'est effacé). Une seule clé du KV RECETTES, « avis » : { "<id>": { note, commentaire, retiree, maj } }.
// 2. Ajout : Serge envoie 1 à 4 photos d'une recette, ou un lien (vidéo Facebook, page de recette), ou les deux. Elles partent en pièces jointes sur la ligne ClickUp CU_RECETTES
//    (Priority Manager de Géraldine) avec un commentaire « [Carnet] », et l'envoi s'inscrit dans la clé « attente ».
//    Sparkl traite ensuite l'envoi dans Claude Code et le retire de « attente » : aucune API payante.
// Deux carnets, même code : Sergio (/recettes-sergio/, clés « avis » et « attente », ligne CU_RECETTES)
// et Mayelle (/recettes-mayelle/, clés « manou:avis » et « manou:attente », ligne CU_RECETTES_MANOU).
export const CARNETS = {
  serge: { nom: "Sergio", cle: "", tache: "CU_RECETTES" },
  manou: { nom: "Mayelle", cle: "manou:", tache: "CU_RECETTES_MANOU" },
};

const ENTETES = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
};
const rep = (corps, status = 200) => new Response(JSON.stringify(corps), { status, headers: ENTETES });
const MAX_PHOTOS = 4, MAX_OCTETS = 10 * 1024 * 1024;

async function lire(env, cle, defaut) {
  return (await env.RECETTES.get(cle, "json")) || defaut;
}

async function ajout(request, env, c) {
  const tache = env[c.tache];
  if (!env.CLICKUP_API_TOKEN || !tache) return rep({ erreur: "ClickUp non branché" }, 503);
  let form;
  try { form = await request.formData(); } catch { return rep({ erreur: "envoi illisible" }, 400); }
  const photos = form.getAll("photo").filter(f => f && typeof f === "object" && String(f.type).startsWith("image/"));
  if (photos.length > MAX_PHOTOS) return rep({ erreur: `${MAX_PHOTOS} photos au plus` }, 400);
  if (photos.some(f => f.size > MAX_OCTETS)) return rep({ erreur: "photo trop lourde" }, 400);
  const mot = String(form.get("mot") || "").slice(0, 1000).trim();
  // Le lien (vidéo Facebook, page de recette) vient du champ lien, ou à défaut du premier lien collé dans le mot.
  const brut = String(form.get("lien") || "").trim() || (mot.match(/https?:\/\/\S+/) || [""])[0];
  let lien = "";
  if (brut) {
    try { const u = new URL(brut); if (/^https?:$/.test(u.protocol)) lien = u.href.slice(0, 1000); } catch {}
    if (!lien) return rep({ erreur: "lien illisible" }, 400);
  }
  if (!photos.length && !lien) return rep({ erreur: "ni photo ni lien" }, 400);

  const quand = new Date();
  const envoi = "envoi-" + quand.toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const noms = [];
  for (const [i, f] of photos.entries()) {
    const nom = `${envoi}-${i + 1}.jpg`;
    const fd = new FormData();
    fd.append("attachment", new File([await f.arrayBuffer()], nom, { type: f.type }));
    const r = await fetch(`https://api.clickup.com/api/v2/task/${tache}/attachment`, {
      method: "POST", headers: { Authorization: env.CLICKUP_API_TOKEN }, body: fd,
    });
    if (!r.ok) return rep({ erreur: "ClickUp a refusé la photo", status: r.status }, 502);
    noms.push(nom);
  }
  const date = quand.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });
  const contenu = [noms.length ? `${noms.length} photo${noms.length > 1 ? "s" : ""}, ${noms.join(", ")}` : "", lien ? `lien ${lien}` : ""].filter(Boolean).join(" ; ");
  const texte = `[Carnet] Nouvelle recette envoyée par ${c.nom} le ${date} (${envoi}) : ${contenu}.` + (mot ? `\nSon mot : « ${mot} »` : "");
  await fetch(`https://api.clickup.com/api/v2/task/${tache}/comment`, {
    method: "POST", headers: { Authorization: env.CLICKUP_API_TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ comment_text: texte, notify_all: true }),
  });

  const attente = await lire(env, c.cle + "attente", []);
  attente.push({ envoi, quand: quand.toISOString(), photos: noms, lien, mot });
  await env.RECETTES.put(c.cle + "attente", JSON.stringify(attente));
  return rep({ ok: true, envoi });
}

export async function recettesApi(request, env, chemin, carnet = "serge") {
  const c = CARNETS[carnet];
  if (!env.RECETTES) return rep({ erreur: "stockage non branché" }, 503);

  if (chemin === "avis" && request.method === "GET") return rep(await lire(env, c.cle + "avis", {}));
  if (chemin === "attente" && request.method === "GET") return rep({ nombre: (await lire(env, c.cle + "attente", [])).length });
  if (chemin === "ajout" && request.method === "POST") return ajout(request, env, c);

  const m = chemin.match(/^avis\/([a-z0-9-]{1,80})$/);
  if (m && request.method === "POST") {
    let d;
    try { d = await request.json(); } catch { return rep({ erreur: "requête illisible" }, 400); }
    const tous = await lire(env, c.cle + "avis", {});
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
    await env.RECETTES.put(c.cle + "avis", JSON.stringify(tous));
    return rep(a);
  }
  return rep({ erreur: "inconnu" }, 404);
}
