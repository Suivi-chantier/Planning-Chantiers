// api/_cron/cron-invest-rappel-matin.js — Rappel du matin des commerciaux Invest (projet
// crm-rigueur-commerciaux, tâche 5). Ce job ne calcule rien et n'envoie rien lui-même : il demande à la
// fonction Edge invest-rappel-matin de le faire, avec la clé serveur du projet (même chemin que
// cron-portail-recap.js → portail-recap-hebdo). La fonction Edge compte les actions du jour et les
// prospects en retard (mêmes règles que « Ma journée ») et envoie notification + e-mail.
//
//   ?job=invest_rappel_matin                       créneau pg_cron, du lundi au vendredi à 7 h 30 (Paris)
//   ?job=invest_rappel_matin&dry_run=1[&date=AAAA-MM-JJ]
//                                                  essai : ce qui serait envoyé, sans rien envoyer ni écrire
//
// Secret : SUPABASE_SERVICE_ROLE_KEY, déjà présente côté Vercel. Absente → erreur explicite.

async function runInvestRappelMatin(req) {
  const url = process.env.VITE_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("VITE_SUPABASE_URL manquante côté Vercel.");
  if (!cle) throw new Error("SUPABASE_SERVICE_ROLE_KEY manquante côté Vercel : invest-rappel-matin refuse les appels sans elle.");
  const q = req?.query || {};
  const essai = q.dry_run === "1" || q.dry_run === "true";
  const corps = essai ? { dry_run: true, ...(q.date ? { date: String(q.date).slice(0, 10) } : {}) } : {};
  const rep = await fetch(`${url}/functions/v1/invest-rappel-matin`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}`, apikey: cle },
    body: JSON.stringify(corps),
  });
  let donnees = null;
  try { donnees = await rep.json(); } catch { /* corps non JSON */ }
  if (!rep.ok) throw new Error(`invest-rappel-matin a répondu ${rep.status} : ${donnees?.error || "réponse illisible"}`);
  return donnees;
}

module.exports = { runInvestRappelMatin };
