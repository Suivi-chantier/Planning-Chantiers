// api/_cron/cron-passerelles-abandons.js — Passerelles Invest ↔ Rénovation,
// lot 2, décision Q3 de François : un bien transmis à la Rénovation puis
// abandonné côté Invest (avis « Pas intéressant » ou ancien « Abandonné »,
// offre « Refusée » / « Abandonnée » dans la carte « Offre d'achat » ou ancien
// statut « Offre refusée », ou bien archivé dans le Stock de biens) → notification au chargé d'affaires de
// l'opération (à défaut, au responsable des transmissions des Réglages).
//
// POURQUOI UNE TÂCHE PLANIFIÉE : le statut d'un bien change à plusieurs
// endroits côté navigateur (formulaire du bien, visite terrain, décision
// rapide du tableau de bord, archivage). Une détection côté serveur, à un
// seul endroit, voit TOUS ces changements sans toucher à aucun de ces écrans.
//
// Ce que fait le job (aucune écriture côté Rénovation ni côté Invest) :
//   1. interrupteur « Passerelles » coupé → rien (aucune autre lecture) ;
//   2. relit les opérations transmises et leurs biens, applique les règles
//      pures (planAbandons, src/Passerelles/passerellesTransmission.mjs) ;
//   3. pour chaque nouvel abandon : destinataire (règle Q1,
//      passerellesNotificationsV1.mjs), puis send-push mode « personne »
//      (type P2) ; l'abandon est inscrit dans notifications_etat (type P2)
//      seulement APRÈS une écriture réussie en boîte (ou si la personne l'a
//      déjà) : sinon il repartira au prochain passage ;
//   4. bien redevenu actif → l'inscription est retirée (un nouvel abandon
//      sera renotifié).
// Sans destinataire : rien n'est envoyé, le résumé le dit (« transmission
// sans destinataire : à désigner dans les Réglages »).
//
// Écritures : la boîte de réception (par send-push) et notifications_etat,
// rien d'autre. `&simulation=1` : liste ce qui serait envoyé, sans rien
// envoyer ni écrire.
// Créneaux : fenêtre du dispatcher (appels déjà en place à 02h UTC et 14h50
// UTC, jours ouvrés), ou `?job=passerelles_abandons` à la main.

const { appelerSendPush } = require("./cron-push-reportes.js");

const TABLE_ETAT = "notifications_etat";

async function modules() {
  const [T, N, P] = await Promise.all([
    import("../../src/Passerelles/passerellesTransmission.mjs"),
    import("../../supabase/functions/_partage/passerellesNotificationsV1.mjs"),
    import("../../src/Passerelles/passerellesInvestRenovation.mjs"),
  ]);
  return { T, N, P };
}

/** utilisateurs + compte de connexion (rapprochement par e-mail, comme send-push). */
async function lireUtilisateurs(supabase) {
  const { data, error } = await supabase.from("utilisateurs").select("id, email, nom, role, actif, branches");
  if (error) throw new Error(`utilisateurs : ${error.message}`);
  const comptes = new Map();
  for (let page = 1; page <= 20; page++) {
    const { data: lot, error: e } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (e) throw new Error(`comptes de connexion : ${e.message}`);
    for (const u of lot.users) if (u.email) comptes.set(u.email.toLowerCase(), u.id);
    if (lot.users.length < 1000) break;
  }
  return (data || []).map((u) => ({ ...u, auth_id: u.email ? comptes.get(String(u.email).toLowerCase()) || null : null }));
}

async function runPasserellesAbandons(req, supabase) {
  const simulation = ["1", "true", "oui"].includes(String(req?.query?.simulation || "").toLowerCase());
  const { T, N, P } = await modules();

  const { data: cfg, error: errCfg } = await supabase.from("planning_config").select("value").eq("key", P.CLE_PASSERELLES).maybeSingle();
  if (errCfg) throw new Error(`réglage des passerelles illisible : ${errCfg.message}`);
  const interrupteur = cfg?.value ?? null;
  if (P.lireInterrupteurPasserelles(interrupteur).mode === "coupe") return { ok: true, ignore: "Passerelles coupées dans les Réglages : rien à faire." };

  const { data: operations, error: errOps } = await supabase.from("operations")
    .select("id, nom, charge_affaires_id, charge_affaires_nom, archive_le, invest_bien_id").not("invest_bien_id", "is", null);
  if (errOps) throw new Error(`opérations transmises illisibles (migration du lot 2 appliquée ?) : ${errOps.message}`);
  if (!operations?.length) return { ok: true, simulation, operations_transmises: 0 };

  const ids = [...new Set(operations.map((o) => o.invest_bien_id))];
  const [{ data: biens, error: errBiens }, { data: etats, error: errEtats }] = await Promise.all([
    supabase.from("invest_biens").select("id, adresse, ville, statut, archive_le, offre_statut:visite_data->offre_achat->>statut").in("id", ids),
    supabase.from(TABLE_ETAT).select("cle_objet").eq("type", N.TYPE_ABANDON),
  ]);
  if (errBiens) throw new Error(`biens Invest : ${errBiens.message}`);
  if (errEtats) throw new Error(`${TABLE_ETAT} : ${errEtats.message}`);

  const plan = T.planAbandons({ operations, biens: biens || [], etats: etats || [], cle: N.cleEtatAbandon });
  const utilisateurs = plan.aNotifier.length ? await lireUtilisateurs(supabase) : [];
  const resultat = {
    ok: true, simulation, operations_transmises: operations.length,
    abandons_a_notifier: plan.aNotifier.length, biens_introuvables: plan.biensIllisibles, a_oublier: plan.aOublier.length, detail: [],
  };

  for (const x of plan.aNotifier) {
    const dest = N.destinataireNotification({ operation: x.operation, interrupteur, utilisateurs });
    const contenu = N.contenuAbandon({ operation: x.operation, bienLibelle: T.libelleBien(x.bien), motif: x.abandon.motif, libelleMotif: x.abandon.libelle });
    const ligne = { operation: x.operation.nom, bien: T.libelleBien(x.bien), motif: x.abandon.libelle, destinataire: dest.ok ? dest.utilisateur.nom || dest.utilisateur.email : null, message: dest.message };
    if (simulation || !dest.ok) { resultat.detail.push(ligne); continue; }
    try {
      const r = await appelerSendPush({ mode: "personne", type: contenu.type, utilisateur_id: dest.utilisateur.id, titre: contenu.titre, texte: contenu.texte, lien: contenu.lien, cle_regroupement: contenu.cle_regroupement });
      ligne.push_statut = r?.push_statut || null;
      ligne.bloque_par = r?.bloque_par || null;
      const ecrite = (r?.ecrites_en_boite || 0) > 0 || r?.bloque_par === "deja_notifie";
      if (ecrite) {
        const maintenant = new Date().toISOString();
        const { error } = await supabase.from(TABLE_ETAT).upsert(
          [{ type: N.TYPE_ABANDON, cle_objet: x.cleEtat, etat: x.abandon.motif, notifie_le: maintenant, maj_le: maintenant }],
          { onConflict: "type,cle_objet", ignoreDuplicates: true },
        );
        ligne.inscrit = !error;
        if (error) ligne.error = `${TABLE_ETAT} : ${error.message} (notification écrite, abandon non inscrit : il sera repris)`;
      } else {
        ligne.inscrit = false;
        ligne.raison = "Rien d'écrit en boîte de réception (notifications coupées ?) : abandon non inscrit, repris au prochain passage.";
      }
    } catch (e) {
      ligne.error = e.message;
    }
    resultat.detail.push(ligne);
  }

  if (!simulation && plan.aOublier.length) {
    const { error } = await supabase.from(TABLE_ETAT).delete().eq("type", N.TYPE_ABANDON).in("cle_objet", plan.aOublier);
    resultat.oubliees = error ? 0 : plan.aOublier.length;
    if (error) resultat.erreur_oubli = `${TABLE_ETAT} : ${error.message}`;
  }
  return resultat;
}

module.exports = { runPasserellesAbandons };
