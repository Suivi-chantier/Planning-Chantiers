// scripts/verif-relance-clients-coupee.mjs — relance quotidienne aux clients coupée
// tant que l'interrupteur n'est pas ouvert (projet portail client Invest,
// décision de Matthieu du 11/12/2026).
//
//   node scripts/verif-relance-clients-coupee.mjs
//
// 1. Fonction pure lireInterrupteurRelanceClients : seule la valeur exacte
//    { envoi_reel: true } ouvre ; absence, erreur de lecture ou autre valeur = coupé,
//    avec le motif « relance aux clients pas encore autorisée ».
// 2. Contrôle statique de supabase/functions/send-mission-daily-reminders/index.ts :
//    l'interrupteur est lu avant la lecture des tâches et avant tout envoi ; coupé,
//    les tâches « Client » sont écartées sans être marquées relancées ni en erreur,
//    et comptées à part dans la réponse (bloque_clients + motif).
//
// Aucun e-mail envoyé, aucun accès réseau ni base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  lireInterrupteurRelanceClients, CLE_RELANCE_CLIENTS, MOTIF_RELANCE_CLIENTS_BLOQUEE, estResponsableClient,
} from "../supabase/functions/_partage/emailsMissionClient.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
let ok = 0;
const echecs = [];
function verifier(cond, libelle) {
  if (cond) ok += 1;
  else { echecs.push(libelle); console.log(`  ÉCHEC — ${libelle}`); }
}

console.log("1. Interrupteur « relance_quotidienne_clients » (fermé par défaut)");
verifier(CLE_RELANCE_CLIENTS === "relance_quotidienne_clients", "clé planning_config = relance_quotidienne_clients");
verifier(MOTIF_RELANCE_CLIENTS_BLOQUEE === "relance aux clients pas encore autorisée", "motif exact");
const ouvert = lireInterrupteurRelanceClients({ envoi_reel: true });
verifier(ouvert.envoiReel === true && ouvert.motif === "", "{ envoi_reel: true } → ouvert");
const fermes = [
  ["aucune ligne (null)", null],
  ["undefined", undefined],
  ["objet vide", {}],
  ["envoi_reel false", { envoi_reel: false }],
  ["envoi_reel \"true\" (texte)", { envoi_reel: "true" }],
  ["envoi_reel 1", { envoi_reel: 1 }],
  ["true seul", true],
  ["texte", "envoi_reel"],
  ["tableau", [{ envoi_reel: true }]],
  ["autre clé", { envoiReel: true }],
];
for (const [libelle, valeur] of fermes) {
  const r = lireInterrupteurRelanceClients(valeur);
  verifier(r.envoiReel === false && r.motif.startsWith(MOTIF_RELANCE_CLIENTS_BLOQUEE), `${libelle} → coupé avec motif`);
}
const erreur = lireInterrupteurRelanceClients({ envoi_reel: true }, { erreurLecture: true });
verifier(erreur.envoiReel === false && erreur.motif.startsWith(MOTIF_RELANCE_CLIENTS_BLOQUEE), "erreur de lecture → coupé même si la valeur dit true");
verifier(estResponsableClient("Client") && estResponsableClient(" Client ") && !estResponsableClient("Matthieu"), "estResponsableClient inchangé");

console.log("2. Fonction send-mission-daily-reminders (contrôle statique)");
const src = readFileSync(join(racine, "supabase/functions/send-mission-daily-reminders/index.ts"), "utf8");
const pos = (motif) => { const m = motif instanceof RegExp ? motif.exec(src) : null; return m ? m.index : src.indexOf(motif); };
const iImport = pos(/import \{[^}]*lireInterrupteurRelanceClients[^}]*\} from "\.\.\/_partage\/emailsMissionClient\.mjs";/);
const iLecture = pos(/from\("planning_config"\)\.select\("value"\)\.eq\("key", CLE_RELANCE_CLIENTS\)\.maybeSingle\(\)/);
const iInter = pos(/const relanceClients = lireInterrupteurRelanceClients\(eCfgRelance \? null : cfgRelance\?\.value \?\? null, \{ erreurLecture: !!eCfgRelance \}\);/);
const iTaches = pos('.from("invest_mission_actions")');
const iToken = pos("await getGmailAccessToken()");
const iEnvoi = pos("await sendGmailMessage(");
const iConstruit = pos("construireEmailRelanceClient({");
verifier(iImport >= 0, "importe lireInterrupteurRelanceClients du module partagé");
verifier(iLecture > 0 && iInter > iLecture, "lit le réglage relance_quotidienne_clients (erreur de lecture = coupé)");
verifier(iInter > 0 && iInter < iTaches && iInter < iToken && iInter < iEnvoi && iInter < iConstruit, "interrupteur lu avant la lecture des tâches, le jeton Gmail et tout envoi");
verifier(/if \(!relanceClients\.envoiReel\) requete = requete\.or\(`responsable\.is\.null,responsable\.neq\.\$\{RESPONSABLE_CLIENT\}`\);/.test(src), "coupé : les tâches « Client » sont exclues de la requête des tâches à relancer");
verifier(/const actions = relanceClients\.envoiReel \? dues : dues\.filter\(\(a: any\) => !estResponsableClient\(a\?\.responsable\)\);/.test(src), "coupé : filet — aucune tâche « Client » dans la liste à envoyer");
verifier(/for \(const action of actions\)/.test(src) && !/for \(const action of dues\)/.test(src), "la boucle d'envoi ne parcourt que la liste filtrée");
const iGarde = pos("if (pourClient && !relanceClients.envoiReel) continue;");
verifier(iGarde > 0 && iGarde < iConstruit && iGarde < iEnvoi, "garde-fou dans la boucle, avant construction et envoi de l'e-mail client");
verifier(/bloque_clients: bloqueClients,/.test(src) && /bloque_clients_motif: relanceClients\.envoiReel \? null : relanceClients\.motif,/.test(src), "réponse : bloque_clients et motif");
verifier(/relance_clients: relanceClients\.envoiReel \? "autorisée" : "coupée",/.test(src), "réponse : état de l'interrupteur");
// Les tâches retenues ne sont jamais écrites : les seules mises à jour portent sur la tâche en cours d'envoi.
const ecritures = src.match(/from\("invest_mission_actions"\)\.update\(/g) || [];
verifier(ecritures.length === 2, "seulement 2 écritures sur les tâches (envoi réussi, erreur d'envoi), toutes deux dans la boucle");
const iBoucle = pos("for (const action of actions)");
verifier(src.indexOf('from("invest_mission_actions").update(') > iBoucle, "aucune écriture sur une tâche avant la boucle d'envoi");
verifier(!/planning_config"\)\.(upsert|insert|update)/.test(src), "la fonction ne crée ni ne modifie le réglage");
verifier(src.includes("const { subject, body } = courrielClient ? { subject: courrielClient.sujet, body: courrielClient.texte } : buildReminder(action, todayIso);"), "relance aux collaborateurs inchangée (buildReminder)");

console.log(`\n${ok} contrôles réussis, ${echecs.length} échec(s).`);
if (echecs.length) process.exit(1);
