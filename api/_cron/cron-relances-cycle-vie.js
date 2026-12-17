// api/_cron/cron-relances-cycle-vie.js — Relances e-mail du cycle de vie du
// chantier (Refonte Opérations, lot 3) :
//   - devis envoyé non signé (famille Devis) ;
//   - facture d'acompte émise non réglée, devis signé sans facture d'acompte,
//     réception faite sans facture de solde, facture de solde non réglée
//     (famille Facturation) ;
//   - chantier planifié ou en cours sans « Phasage créé » validé (famille
//     Phasage) : le délai réglé AVANT la date de début du chantier (première
//     date prévue au phasage, sinon premier jour posé au planning), puis
//     chaque semaine ; lien vers la fiche chantier dans l'application.
// E-mail au RESPONSABLE de la famille de l'étape (Devis pour le devis,
// Facturation pour l'acompte), réglé dans Réglages → Relances ; première
// relance après le délai réglé (7 jours par défaut), puis chaque semaine.
// Pas de responsable réglé, compte inactif ou sans adresse : rien ne part
// (statut « impossible », affiché sur la fiche chantier).
//
// INTERRUPTEUR : planning_config « relances_cycle_vie ». Absent ou éteint →
// la tâche s'arrête AVANT toute lecture et n'envoie RIEN (livré éteint).
//
// Une seule logique : qui relancer et quand vient de
// src/Renovation/relancesCycleVie.mjs, le même module que la fiche chantier.
// Anti-doublon : la ligne de relances_cycle_vie (chantier, type, référence,
// période) est RÉSERVÉE avant l'envoi (contrainte d'unicité) ; un échec
// d'envoi la marque « echec » et pourra être retenté le lendemain.
//
// NOTIFICATION SUR TÉLÉPHONE (projet relances-cycle-vie-responsables, tâche 4) :
// après les e-mails, UNE notification par responsable (type R1 du catalogue
// des notifications, mode « personne » de send-push), qui liste les relances
// dont l'e-mail est PARTI pendant ce passage. E-mail en échec → rien pour
// cette relance. Notification en échec → l'e-mail reste envoyé, l'échec est
// noté dans le résultat, jamais d'exception. Interrupteur des relances éteint
// → la tâche s'arrête avant (ni e-mail, ni notification). Interrupteur
// général des notifications, type R1, préférence personnelle, plage de
// silence et rôle ouvrier : décidés par send-push (moteur commun).
//
// Appelé par api/cron-dispatcher.js (?job=relances_cycle_vie), créneau GitHub
// .github/workflows/cron-dispatcher.yml. N'ajoute aucune fonction Vercel.

const PLAFOND_PAR_PASSAGE = 30; // garde-fou : au-delà, le reste part au passage suivant

/** Appel serveur de send-push (même fonction que les autres notifications). Chargé à la demande. */
function appelerSendPushParDefaut(corps) {
  return require("./cron-push-reportes.js").appelerSendPush(corps);
}

/**
 * Une notification par responsable pour les relances envoyées par e-mail.
 * Ne lève jamais : chaque échec est rendu dans le résultat.
 */
async function notifierRelancesEnvoyees(R, envoyees, todayISO, appelerSendPush) {
  const sortie = { a_notifier: 0, ecrites_en_boite: 0, deja_notifiees: 0, bloquees: 0, echecs: 0, detail: [] };
  let notifications;
  try { notifications = R.notificationsRelancesEnvoyees({ envoyees, todayISO }); }
  catch (e) { sortie.echecs++; sortie.detail.push({ error: `construction des notifications : ${e.message}` }); return sortie; }
  sortie.a_notifier = notifications.length;
  for (const n of notifications) {
    const ligne = { destinataire: n.destinataireNom || n.utilisateur_id, relances: n.nb };
    try {
      const r = await appelerSendPush({
        mode: "personne", type: n.type, utilisateur_id: n.utilisateur_id,
        titre: n.titre, texte: n.texte, lien: n.lien, cle_regroupement: n.cle_regroupement,
      });
      ligne.push_statut = r?.push_statut || null;
      ligne.bloque_par = r?.bloque_par || null;
      if ((r?.ecrites_en_boite || 0) > 0) sortie.ecrites_en_boite++;
      else if (r?.bloque_par === "deja_notifie") sortie.deja_notifiees++;
      else sortie.bloquees++;
    } catch (e) {
      sortie.echecs++;
      ligne.error = String(e?.message || e).slice(0, 300);
    }
    sortie.detail.push(ligne);
  }
  return sortie;
}

let _modules = null;
async function modules() {
  if (!_modules) {
    const [relances, liens] = await Promise.all([
      import("../../src/Renovation/relancesCycleVie.mjs"),
      import("../../src/Renovation/progbatLiens.mjs"),
    ]);
    _modules = { relances, liens };
  }
  return _modules;
}

async function lireTout(supabase, table, colonnes, ordre = null) {
  const lignes = [];
  for (let debut = 0; ; debut += 1000) {
    let q = supabase.from(table).select(colonnes);
    if (ordre) q = q.order(ordre); // pages stables quand la table dépasse 1000 lignes
    const { data, error } = await q.range(debut, debut + 999);
    if (error) throw new Error(`${table} : ${error.message}`);
    lignes.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return lignes;
}

/**
 * deps : { envoyerMail(req, to, subject, html) → { ok, status, data } }
 * t    : parisNow() du dispatcher ({ dateIso })
 */
async function runRelancesCycleVie(req, supabase, t, envoyerMail, appelerSendPush = appelerSendPushParDefaut) {
  const { relances: R, liens: L } = await modules();

  // 1. Interrupteur — lu en premier, rien d'autre n'est lu s'il est éteint.
  const { data: cfg, error: errCfg } = await supabase.from("planning_config")
    .select("value").eq("key", R.CLE_REGLAGES_RELANCES).maybeSingle();
  if (errCfg) throw new Error(`réglage des relances illisible : ${errCfg.message}`);
  const reglages = R.lireReglagesRelances(cfg?.value);
  if (!reglages.actif) {
    return { ok: true, actif: false, envoyees: 0, raison: "Relances désactivées dans les Réglages : aucun e-mail envoyé." };
  }

  // 2. Données (clé service : lecture complète).
  const [chantiers, operations, lignesCycleVie, phasages, factures, liensProjets, utilisateurs, journal] = await Promise.all([
    lireTout(supabase, "chantiers", "id, operation_id, nom, statut, archive_le, charge_affaires_id, charge_affaires_nom"),
    lireTout(supabase, "operations", "id, nom, charge_affaires_id, charge_affaires_nom"),
    lireTout(supabase, "chantier_cycle_vie", "chantier_id, etape_id, etat"),
    lireTout(supabase, "phasages", "id, chantier_id, chantier_nom, plan_travaux, ouvrages, updated_at"),
    lireTout(supabase, "chantier_factures_client", "id, chantier_id, ligne_id, numero, statut, source, date_facture, date_encaissement, montant_ttc, created_at, progbat_bill_id, progbat_bill_code, progbat_quote_id, progbat_type, progbat_situation_number, progbat_document_date"),
    lireTout(supabase, "chantier_projets", "chantier_id, projet_id"),
    lireTout(supabase, "utilisateurs", "id, nom, email, actif, role"),
    lireTout(supabase, "relances_cycle_vie", "chantier_id, type, reference, periode, statut, envoye_le"),
  ]);
  const reglements = await lireTout(supabase, "chantier_factures_reglements", "id, facture_id, montant, annule");
  // Planning hebdomadaire (relance phasage : premier jour posé au planning
  // quand le phasage n'a aucune date prévue). Mêmes colonnes que la fiche.
  const cellulesPlanning = await lireTout(supabase, "planning_cells", `id, ${R.COLONNES_PLANNING_RELANCE_PHASAGE}`, "id");
  // Échéancier par défaut (Réglages), comme la fiche : facture de solde.
  const { data: cfgEch, error: errEch } = await supabase.from("planning_config")
    .select("value").eq("key", "echeancier_facturation").maybeSingle();
  if (errEch) throw new Error(`échéancier de facturation illisible : ${errEch.message}`);
  const echeancierDefaut = Array.isArray(cfgEch?.value?.lignes) && cfgEch.value.lignes.length ? cfgEch.value.lignes : null;
  const projetIds = [...new Set(liensProjets.map((l) => l.projet_id).filter(Boolean))];
  const quoteParChantier = {};
  if (projetIds.length) {
    const { data: projets, error } = await supabase.from("profero_projets").select("id, progbat_devis_id").in("id", projetIds);
    if (error) throw new Error(`profero_projets : ${error.message}`);
    const parId = new Map((projets || []).map((p) => [p.id, p.progbat_devis_id]));
    liensProjets.forEach((l) => { if (parId.get(l.projet_id)) quoteParChantier[l.chantier_id] = parId.get(l.projet_id); });
  }

  const dossiers = R.construireDossiersRelances({
    chantiers, operations, lignesCycleVie, phasages, factures, reglements, quoteParChantier, utilisateurs, echeancierDefaut,
    cellulesPlanning,
  });
  const plan = R.planifierRelances({ dossiers, journal, reglages, todayISO: t.dateIso, utilisateurs });

  // 3. Envoi : réservation → e-mail → statut.
  const resultat = { ok: true, actif: true, delai_jours: reglages.delaiJours, dues: plan.aEnvoyer.length, envoyees: 0, echecs: 0, deja_reservees: 0, reportees: 0, par_statut: plan.parStatut };
  const envoyeesCePassage = []; // relances dont l'e-mail est parti (→ notification)
  for (const r of plan.aEnvoyer) {
    if (resultat.envoyees + resultat.echecs >= PLAFOND_PAR_PASSAGE) { resultat.reportees++; continue; }
    const cle = { chantier_id: r.chantierId, type: r.type, reference: r.reference, periode: r.periode };
    let reservee = false;
    const ins = await supabase.from("relances_cycle_vie")
      .insert({ ...cle, destinataire: r.destinataire, statut: "en_cours" }).select("id").maybeSingle();
    if (!ins.error) reservee = true;
    else if (ins.error.code === "23505") {
      // Déjà réservée : on ne reprend que si l'envoi précédent a échoué.
      const rep = await supabase.from("relances_cycle_vie")
        .update({ statut: "en_cours", destinataire: r.destinataire, envoye_le: new Date().toISOString() })
        .match({ ...cle, statut: "echec" }).select("id");
      reservee = !rep.error && (rep.data || []).length > 0;
    } else if (ins.error.code === "23514") {
      // Type refusé par la contrainte de la base (migration des nouveaux types
      // pas encore appliquée) : cette relance ne part pas, les autres oui.
      resultat.type_refuse = (resultat.type_refuse || 0) + 1;
      continue;
    } else throw new Error(`relances_cycle_vie : ${ins.error.message}`);
    if (!reservee) { resultat.deja_reservees++; continue; }

    const d = r.dossier;
    const lien = R.lienRelance({ type: r.type, dossier: d, lienProgbat: L.lienProgbat, urlApplication: process.env.APP_BASE_URL || undefined });
    const { subject, html } = R.contenuEmailRelance({ type: r.type, dossier: d, periode: r.periode, lien, delaiJours: reglages.delaiJours, todayISO: t.dateIso });
    let envoi;
    try { envoi = await envoyerMail(req, r.destinataire, subject, html); }
    catch (e) { envoi = { ok: false, status: "exception", data: { error: e.message } }; }
    await supabase.from("relances_cycle_vie")
      .update({ statut: envoi.ok ? "envoyee" : "echec", detail: envoi.ok ? null : String(envoi.data?.error || envoi.status || "échec").slice(0, 300) })
      .match(cle);
    if (envoi.ok) {
      resultat.envoyees++;
      envoyeesCePassage.push({ destinataireId: r.destinataireId, destinataireNom: r.destinataireNom, chantierId: r.chantierId, chantierNom: d?.chantierNom, type: r.type, periode: r.periode });
    } else resultat.echecs++;
  }

  // 4. Notification sur téléphone : une par responsable, seulement pour les
  // e-mails partis. Jamais d'exception : l'e-mail reste envoyé quoi qu'il arrive.
  resultat.notifications = envoyeesCePassage.length
    ? await notifierRelancesEnvoyees(R, envoyeesCePassage, t.dateIso, appelerSendPush)
    : { a_notifier: 0, ecrites_en_boite: 0, deja_notifiees: 0, bloquees: 0, echecs: 0, detail: [] };
  return resultat;
}

module.exports = { runRelancesCycleVie, notifierRelancesEnvoyees, PLAFOND_PAR_PASSAGE };
