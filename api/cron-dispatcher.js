// api/cron-dispatcher.js — Routeur unique des tâches planifiées.
//
// Plan Vercel Hobby = 12 fonctions serverless maximum, et les crons Vercel
// natifs sont désactivés sur ce plan depuis fin 2024. Les créneaux vivent donc
// dans GitHub Actions (.github/workflows/) ou, pour les notifications sur
// téléphone, dans pg_cron (Supabase) ; tous appellent cette unique fonction ;
// les handlers métier vivent dans api/_cron/, un dossier NON déployé en
// fonctions. Ajouter une tâche n'ajoute ainsi aucune fonction.
//
// Deux façons de router, dans cet ordre :
//
//   1. `?job=<nom>` — explicite. Le créneau dit ce qu'il veut, et c'est cela
//      qui tourne. C'est la façon à privilégier pour toute nouvelle tâche, et
//      le seul moyen de rejouer une tâche à la main hors de son créneau.
//
//   2. Fenêtre horaire Paris — historique. L'heure UTC d'un cron étant figée,
//      le dispatcher déduisait la tâche de l'heure et du jour Paris. Cela
//      fonctionne tant que les fenêtres ne se recouvrent pas, ce qui devient
//      faux dès qu'une tâche de plus veut le matin : la veille Invest occupe
//      3h-5h, le récap commandes 5h-11h le vendredi. Les créneaux existants
//      continuent d'utiliser ce mode, les nouveaux passent par `job`.
//
// Créneaux en place (.github/workflows/cron-dispatcher.yml et
// cron-invest-tableau-bord.yml) :
//   Vendredi 06h UTC       → récap commandes                (fenêtre)
//   Lun-Ven 14h50 UTC      → rappel rapport ouvriers        (fenêtre)
//   Lun-Ven 02h UTC        → veille échéances Invest        (fenêtre)
//   Lun-Ven 05h UTC        → tableau de bord Invest par mail (?job=)
//   Tous les jours 21h30 UTC → contrôle du journal d'avancement (?job=)
//   Lun-Ven 06h15 UTC      → relances devis / acompte         (?job=)
//
// Notifications sur téléphone : créneaux tenus par la BASE, pas par GitHub.
// Les « schedule » GitHub de ces 7 tâches ne partaient pas, ou avec des heures
// de retard (constat du 09/11/2026). Depuis, pg_cron + pg_net (Supabase)
// appellent `?job=` à la minute près, avec une clé lue dans Supabase Vault
// (nom `cron_secret`) — supabase/migrations/20261109134233_cron_notifications_push.sql.
// La valeur rangée dans le Vault est celle de CRON_SECRET_BASE, une clé
// distincte de CRON_SECRET (dont la valeur n'est plus lisible dans Vercel) :
// ce dispatcher, et lui seul, accepte l'une ou l'autre (voir le handler).
// Chaque job pg_cron est planifié sur les deux heures UTC possibles (été /
// hiver) et ne fait rien si l'heure de Paris n'est pas la bonne : un seul
// appel par jour, à l'heure de Paris, été comme hiver. Le `pas_avant` reste
// passé en seconde garde. Les workflows GitHub du même nom ne servent plus
// qu'au lancement à la main (simulation par défaut).
//   Lun-Ven 7h05 Paris   → push reportés        (?job=push_reportes)
//   Lun-Ven 8h05 Paris   → C3 commandes à passer (?job=push_materiaux ; le job
//                          ignore lui-même tout appel avant 8h Paris)
//   Lun-Ven 8h15 Paris   → F1 facture à émettre (?job=factures_a_emettre&pas_avant=8)
//   Lundi   8h30 Paris   → D3 synthèse de la semaine (?job=synthese_semaine&pas_avant=8)
//   Lun-Ven 8h45 Paris   → D2 nouveau chantier signé (?job=nouveaux_chantiers&pas_avant=8)
//   Lun-Ven 9h05 Paris   → C4 / C5 / D1 alertes chantiers (?job=alertes_chantiers&pas_avant=9)
//   Lun-Ven 7h35 Paris   → S1 / S2 alertes fiche sécurité (?job=alertes_securite&pas_avant=7)
//   Lun-Ven 18h30 Paris  → C1 + C2 point du soir des conducteurs
//                          (?job=point_conducteurs&pas_avant=18:30)
//   Vendredi 16h05 Paris → récapitulatif hebdomadaire des clients Invest
//                          (?job=portail_recap_hebdo ; pg_cron « portail_recap_hebdo »,
//                          20261211100000_portail_client_invest_recap_hebdo.sql)
//   Lun-Ven 6h15 Paris   → collecte des sources du quotidien immobilier
//                          (?job=quotidien_collecte ; pg_cron « quotidien_collecte »,
//                          20261211130000_quotidien_collecte.sql)
//   Lun-Ven 6h45 Paris   → brouillons du quotidien rédigés par l'IA, prêts à 7h,
//                          e-mail à la seule adresse Profero de Matthieu
//                          (?job=quotidien_brouillons ; pg_cron « quotidien_brouillons »,
//                          20261214180000_quotidien_brouillons.sql)
//   Lun-Ven 7h30 Paris   → rappel du matin des commerciaux Invest (actions du jour,
//                          prospects en retard ; notification + e-mail)
//                          (?job=invest_rappel_matin ; pg_cron « invest_rappel_matin »,
//                          20261215150000_invest_rappel_matin.sql)

const { createClient } = require("@supabase/supabase-js");
const { verifierAppelServeur } = require("./_lib/autorisationServeur");
// Les handlers métier vivent dans api/_cron/ (dossier NON déployé en fonctions)
// et ne sont joignables qu'à travers ce dispatcher.
const { runRappelRapport, parisNow, heureAttendue, envoyerMail } = require("./_cron/cron-rappel-rapport.js");
const { runRecapCommandes }    = require("./_cron/cron-recap-commandes.js");
const { runInvestEcheances }   = require("./_cron/cron-invest-echeances.js");
const { runInvestTableauBord } = require("./_cron/cron-invest-tableau-bord.js");
const { runJournalAvancement } = require("./_cron/cron-journal-avancement.js");
const { runRelancesCycleVie }  = require("./_cron/cron-relances-cycle-vie.js");
const { runPushReportes, runPushSimulation } = require("./_cron/cron-push-reportes.js");
const { runFacturesAEmettre } = require("./_cron/cron-factures-a-emettre.js");
const { runPushMateriaux }     = require("./_cron/cron-push-materiaux.js");
const { runPointConducteurs }  = require("./_cron/cron-point-conducteurs.js");
const { runAlertesChantiers }  = require("./_cron/cron-alertes-chantiers.js");
const { runNouveauxChantiers, runSyntheseSemaine } = require("./_cron/cron-notifications-direction.js");
const { runAlertesSecurite }   = require("./_cron/cron-alertes-securite.js");
const { runPasserellesAbandons } = require("./_cron/cron-passerelles-abandons.js");
const { runPasserellesTravaux } = require("./_cron/cron-passerelles-travaux.js");
const { runPortailRecapHebdo, runPortailRecapApercu } = require("./_cron/cron-portail-recap.js");
const { runQuotidienCollecte } = require("./_cron/cron-quotidien-collecte.js");
const { runQuotidienBrouillons } = require("./_cron/cron-quotidien-brouillons.js");
const { runInvestRappelMatin } = require("./_cron/cron-invest-rappel-matin.js");

// Une tâche = un nom, une fenêtre horaire Paris (ou null si elle ne s'appelle
// que par `?job=`), et la fonction à exécuter.
const TACHES = {
  // Récap commandes, vendredi matin.
  recap_commandes: {
    fenetre: (t) => t.weekday === "Vendredi" && t.hour >= 5 && t.hour <= 11,
    run: (req, supabase, t) => runRecapCommandes(req, supabase, t),
  },
  // Rappel du compte rendu aux ouvriers, en fin de journée travaillée.
  rappel_rapport: {
    fenetre: (t) => heureAttendue(t.weekday) !== null && t.hour >= 13 && t.hour <= 19,
    run: (req, supabase, t) => runRappelRapport(req, supabase, t),
  },
  // Veille des échéances Invest, avant l'aube.
  //
  // Invest n'avait aucune automatisation serveur : les dates max de dépôt
  // d'urbanisme, les actions en retard et les relances de biens n'étaient
  // portées à personne tant que quelqu'un n'ouvrait pas l'onglet.
  //
  // Même canal que les autres crons : /api/send-email (Resend). L'Edge
  // Function du CRM ne convient pas — elle exige un actionId, qu'une ligne
  // d'échéance issue de cinq tables différentes n'a pas.
  invest_echeances: {
    fenetre: (t) => heureAttendue(t.weekday) !== null && t.hour >= 3 && t.hour < 5,
    run: (req, supabase, t) => runInvestEcheances(req, supabase, t, envoyerMail),
  },
  // Le tableau de bord Invest, envoyé par mail avant la prise de poste.
  //
  // Appelée par `?job=` et non par fenêtre : 7h Paris tombe dans la fenêtre du
  // récap commandes le vendredi (5h-11h), et les deux partiraient ensemble.
  invest_tableau_bord: {
    fenetre: null,
    run: (req, supabase, t) => runInvestTableauBord(req, supabase, t, envoyerMail),
  },
  // Contrôle nocturne du journal d'avancement daté (refonte du Bilan, 1C) :
  // compte les écarts entre l'état des tâches et le journal. Par `?job=` seulement.
  journal_avancement: {
    fenetre: null,
    // Écart ≠ 0 : notification D4 dans la boîte des admins, sans push.
    run: (req, supabase, t) => runJournalAvancement(req, supabase, t),
  },
  // Relances e-mail du cycle de vie (Refonte Opérations, lot 3) : devis non
  // signé, facture d'acompte non réglée. Par `?job=` seulement. Interrupteur
  // dans Réglages → Relances, ÉTEINT par défaut : éteint, rien ne part.
  relances_cycle_vie: {
    fenetre: null,
    run: (req, supabase, t) => runRelancesCycleVie(req, supabase, t, envoyerMail),
  },
  // Notifications sur téléphone (projet notifications-push) : envoie les push
  // reportés par la plage de silence dont l'heure est venue. Par `?job=`
  // seulement ; passe par l'Edge Function send-push (mode « reportes »).
  push_reportes: {
    fenetre: null,
    run: () => runPushReportes(),
  },
  // Simulation sans envoi ni écriture d'un type de notification sur les vrais
  // utilisateurs : `?job=push_simulation&type=D2`. Par `?job=` seulement.
  push_simulation: {
    fenetre: null,
    run: (req) => runPushSimulation(req),
  },
  // Push F1 « facture à émettre » (projet notifications-push, tâche 7) : même
  // détection que la fiche chantier (factureAEmettre.mjs). N'envoie QUE le
  // push ; le mail reste envoyé par la fiche, comme avant. Par `?job=`
  // seulement ; `&simulation=1` liste sans rien envoyer ni écrire.
  factures_a_emettre: {
    fenetre: null,
    run: (req, supabase, t) => runFacturesAEmettre(req, supabase, t),
  },
  // Notification C3 « Commandes à passer » : même liste que la page (tâche 10),
  // seules les commandes nouvellement à passer, une notification regroupée par
  // jour ; rien de nouveau = aucun envoi. `&simulation=1` : sans envoi. Par `?job=` seulement.
  push_materiaux: {
    fenetre: null,
    run: (req, supabase, t) => runPushMateriaux(req, supabase, t),
  },
  // Point du soir des conducteurs à 18h30 (C1 comptes rendus + C2 demandes de
  // matériel), une seule notification par personne. Même règle « ouvriers
  // attendus » que le rappel du compte rendu. `&simulation=1` : sans envoi ni
  // écriture ; `&date=` en simulation seulement. Par `?job=` seulement.
  point_conducteurs: {
    fenetre: null,
    run: (req, supabase, t) => runPointConducteurs(req, supabase, t),
  },
  // Notifications C4 / C5 / D1 (projet notifications-push, tâche 6) : niveaux
  // d'alerte recalculés avec la chaîne de la page Alertes (alertesEcranV1),
  // comparés à l'état déjà vu (notifications_etat) ; seules les AGGRAVATIONS
  // partent, une notification par type et par passage. Premier passage :
  // référence enregistrée, rien d'envoyé. `&simulation=1` : sans écriture ni
  // envoi. Par `?job=` seulement.
  alertes_chantiers: {
    fenetre: null,
    run: (req, supabase, t) => runAlertesChantiers(req, supabase, t),
  },
  // Notification D2 « nouveau chantier signé » (projet notifications-push,
  // tâche 8) : étape « Devis signé » validée, une notification regroupée par
  // passage, chaque chantier une seule fois (notifications_etat). Premier
  // passage : référence enregistrée, rien d'envoyé. `&simulation=1` : sans
  // écriture ni envoi. Par `?job=` seulement.
  nouveaux_chantiers: {
    fenetre: null,
    run: (req, supabase, t) => runNouveauxChantiers(req, supabase, t),
  },
  // Notification D3 « synthèse de la semaine » (tâche 8) : bandeau du Bilan
  // semaine de la semaine écoulée, mêmes fonctions que l'écran. Relevé absent :
  // la notification le dit. `&simulation=1` (et `&semaine=AAAA-Www`) : sans
  // envoi. Par `?job=` seulement.
  synthese_semaine: {
    fenetre: null,
    run: (req, supabase, t) => runSyntheseSemaine(req, supabase, t),
  },
  // Notifications S1 / S2 « fiche sécurité » (projet fiche-securite-chantier,
  // tâche 7b) : mêmes règles que l'appli (alertesSecurite), chaque alerte une
  // seule fois tant qu'elle reste vraie (notifications_etat), une notification
  // regroupée par type et par jour. `&simulation=1` : sans écriture ni envoi.
  // Par `?job=` seulement.
  alertes_securite: {
    fenetre: null,
    run: (req, supabase, t) => runAlertesSecurite(req, supabase, t),
  },

  // Passerelles Invest ↔ Rénovation, lot 2 (décision Q3) : bien transmis puis
  // abandonné côté Invest → notification P2 au chargé d'affaires (à défaut au
  // responsable des transmissions). Ne fait rien si l'interrupteur des
  // passerelles est coupé. Aucun nouveau créneau : il passe avec les appels
  // déjà en place des jours ouvrés (02h UTC = veille Invest, 14h50 UTC =
  // rappel rapport). `?job=passerelles_abandons&simulation=1` : sans envoi.
  passerelles_abandons: {
    fenetre: (t) => heureAttendue(t.weekday) !== null && ((t.hour >= 3 && t.hour < 5) || (t.hour >= 13 && t.hour <= 19)),
    run: (req, supabase) => runPasserellesAbandons(req, supabase),
  },
  // Passerelles Invest ↔ Rénovation, lot 3 : devis signé, démarrage et fin des
  // travaux d'un bien transmis → notification dans la cloche Invest du
  // conseiller du bien (à défaut, de l'acquéreur), une fois par événement et
  // par opération. Ne fait rien si l'interrupteur des passerelles est coupé.
  // Mêmes créneaux que passerelles_abandons (aucun nouveau réveil).
  // `?job=passerelles_travaux&simulation=1` : sans rien écrire.
  passerelles_travaux: {
    fenetre: (t) => heureAttendue(t.weekday) !== null && ((t.hour >= 3 && t.hour < 5) || (t.hour >= 13 && t.hour <= 19)),
    run: (req, supabase) => runPasserellesTravaux(req, supabase),
  },
  // Portail client Invest, tâche 14 : récapitulatif hebdomadaire par e-mail aux clients qui ont un
  // accès actif à leur espace client. Créneau pg_cron « portail_recap_hebdo » (vendredi 16h05 Paris).
  // Le calcul et l'envoi sont dans la fonction Edge portail-recap-hebdo ; interrupteur d'envoi réel
  // planning_config « portail_recap_hebdo », livré COUPÉ (journal « bloque », rien ne part).
  // Par `?job=` seulement.
  portail_recap_hebdo: {
    fenetre: null,
    run: () => runPortailRecapHebdo(),
  },
  // Aperçu d'un client envoyé à une adresse @groupe-profero.com d'un collaborateur actif (démonstration) :
  // `?job=portail_recap_apercu&client=<uuid>&a=<adresse>`. Jamais au client, rien au journal.
  portail_recap_apercu: {
    fenetre: null,
    run: (req) => runPortailRecapApercu(req),
  },
  // Quotidien immobilier, tâche 15 : collecte des sources officielles (Banque de France, Légifrance,
  // Judilibre, BOFiP, service-public.fr, ANIL, INSEE), du lundi au vendredi à 6h15 Paris (pg_cron
  // « quotidien_collecte »). Chaque source est notée réussie / échec / non configurée : jamais un
  // faux « pas d'actualité ». `&declencheur=manuel` pour une relance à la main. Par `?job=` seulement.
  quotidien_collecte: {
    fenetre: null,
    run: (req, supabase) => runQuotidienCollecte(req, supabase),
  },
  // Quotidien immobilier, tâche 16 : brouillons d'articles rédigés par l'IA à partir des sources officielles et des
  // indicateurs INSEE (jamais la presse ni les taux de référence), du lundi au vendredi à 6h45 Paris (pg_cron
  // « quotidien_brouillons » ; le job n'agit qu'à 6h Paris), puis e-mail à la SEULE adresse Profero de Matthieu.
  // Rien n'est publié sans validation. `&declencheur=manuel` pour un essai à la main. Par `?job=` seulement.
  quotidien_brouillons: {
    fenetre: null,
    run: (req, supabase, t) => runQuotidienBrouillons(req, supabase, t),
  },
  // CRM Invest suivi avec rigueur, tâche 5 : rappel du matin des commerciaux actifs (actions du jour et
  // prospects en retard, mêmes chiffres que « Ma journée »), notification + e-mail, du lundi au vendredi à
  // 7h30 Paris (pg_cron « invest_rappel_matin »). Calcul et envoi dans la fonction Edge invest-rappel-matin.
  // `&dry_run=1` (et `&date=AAAA-MM-JJ`) : ce qui serait envoyé, sans rien envoyer. Par `?job=` seulement.
  invest_rappel_matin: {
    fenetre: null,
    run: (req) => runInvestRappelMatin(req),
  },
};

module.exports = async function handler(req, res) {
  // Auth — fermée par défaut : sans aucun secret configuré, la route refuse
  // (500) au lieu de s'ouvrir. Voir api/_lib/autorisationServeur.js.
  //
  // Deux clés acceptées, ICI SEULEMENT :
  //   - CRON_SECRET      : créneaux GitHub Actions et lancements à la main ;
  //   - CRON_SECRET_BASE : appels pg_cron depuis Supabase (notifications sur
  //     téléphone), qui lisent leur clé dans le Vault. Clé distincte, car la
  //     valeur de CRON_SECRET n'est plus lisible dans Vercel et ne pouvait
  //     donc pas être recopiée dans le Vault.
  // Les autres routes (send-email, snapshots, relevés journaliers, encours
  // fournisseurs…) n'acceptent que CRON_SECRET. Le jeton reçu ne sert qu'à
  // cette vérification : quand un job appelle une autre route (ex.
  // /api/send-email), il utilise CRON_SECRET (enTetesAppelServeur), jamais le
  // jeton entrant. CRON_SECRET_BASE n'ouvre donc rien d'autre que ce dispatcher.
  const acces = verifierAppelServeur(req, [process.env.CRON_SECRET, process.env.CRON_SECRET_BASE]);
  if (!acces.ok) return res.status(acces.status).json({ error: acces.error });

  const t = parisNow();
  const supaUrl = process.env.VITE_SUPABASE_URL;
  // Clé service role en priorité : les crons lisent des tables protégées par RLS
  // (ex. rapports et tables Invest, sans policy anon SELECT). Fallback anon si
  // non configurée.
  const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_KEY;
  if (!supaUrl || !supaKey) {
    return res.status(500).json({ error: "Supabase env vars missing" });
  }
  const supabase = createClient(supaUrl, supaKey, { auth: { persistSession: false } });

  // Sélection des tâches à exécuter.
  const demande = String(req.query?.job || "").trim();
  let aLancer;
  if (demande) {
    if (!TACHES[demande]) {
      // Un nom inconnu est une erreur franche, pas un « rien à faire » : un
      // créneau mal orthographié resterait sinon silencieux pendant des mois.
      return res.status(400).json({
        error: `Tâche inconnue : « ${demande} »`,
        taches: Object.keys(TACHES),
      });
    }
    aLancer = [demande];
  } else {
    aLancer = Object.entries(TACHES)
      .filter(([, tache]) => tache.fenetre && tache.fenetre(t))
      .map(([nom]) => nom);
  }

  if (aLancer.length === 0) {
    return res.status(200).json({
      ok: true,
      skipped: "no_branch_matched",
      time: t,
      hint: "Appel hors des fenêtres horaires Paris configurées. Utiliser ?job=<nom> pour forcer une tâche.",
      taches: Object.keys(TACHES),
    });
  }

  const ranWith = [];
  const summary = {};
  for (const nom of aLancer) {
    try {
      summary[nom] = await TACHES[nom].run(req, supabase, t);
      ranWith.push(nom);
    } catch (e) {
      console.error(`dispatcher ${nom}:`, e);
      summary[nom] = { error: e.message };
    }
  }

  return res.status(200).json({ ok: true, ran: ranWith, requested: demande || null, ...summary });
};
