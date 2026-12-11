// api/_cron/cron-portail-recap.js — Récapitulatif hebdomadaire des clients Invest (projet portail-client-invest,
// tâche 14). Ce job ne calcule rien et n'envoie rien lui-même : il demande à la fonction Edge
// portail-recap-hebdo de le faire, avec la clé serveur du projet (même chemin que les notifications sur
// téléphone → send-push). La fonction Edge détient la messagerie Profero (Apps Script) et l'interrupteur
// d'envoi réel (planning_config « portail_recap_hebdo », livré COUPÉ : rien ne part, le journal note « bloque »).
//
//   ?job=portail_recap_hebdo                                    créneau pg_cron du vendredi 16 h 05 (Paris)
//   ?job=portail_recap_apercu&client=<uuid>&a=<adresse>         aperçu d'UN client envoyé à une adresse
//                                                               @groupe-profero.com d'un collaborateur actif
//                                                               (jamais au client ; rien n'est noté au journal)
//
// Secret : SUPABASE_SERVICE_ROLE_KEY, déjà présente côté Vercel. Absente → erreur explicite.

async function appelerRecap(corps) {
  const url = process.env.VITE_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("VITE_SUPABASE_URL manquante côté Vercel.");
  if (!cle) throw new Error("SUPABASE_SERVICE_ROLE_KEY manquante côté Vercel : portail-recap-hebdo refuse les appels sans elle.");
  const rep = await fetch(`${url}/functions/v1/portail-recap-hebdo`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}`, apikey: cle },
    body: JSON.stringify(corps),
  });
  let donnees = null;
  try { donnees = await rep.json(); } catch { /* corps non JSON */ }
  if (!rep.ok) throw new Error(`portail-recap-hebdo a répondu ${rep.status} : ${donnees?.error || "réponse illisible"}`);
  return donnees;
}

async function runPortailRecapHebdo() {
  return appelerRecap({ mode: "hebdo" });
}

async function runPortailRecapApercu(req) {
  const clientId = String(req?.query?.client || "").trim();
  const destinataire = String(req?.query?.a || "").trim();
  if (!clientId || !destinataire) throw new Error("Préciser le client et l'adresse Profero : ?job=portail_recap_apercu&client=<uuid>&a=<prenom.nom@groupe-profero.com>");
  return appelerRecap({ mode: "apercu", clientId, destinataire });
}

module.exports = { runPortailRecapHebdo, runPortailRecapApercu, appelerRecap };
