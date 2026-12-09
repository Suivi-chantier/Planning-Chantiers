// api/_cron/cron-passerelles-travaux.js — Passerelles Invest ↔ Rénovation,
// lot 3 : l'Invest est prévenu de l'avancement des travaux d'un bien transmis.
//
// Trois événements par opération transmise, chacun notifié UNE SEULE FOIS
// (règles pures : etatTravaux / planNotificationsTravaux de
// src/Invest/travauxRenovation.mjs) :
//   - devis signé   : étape « Devis signé » validée sur au moins un chantier ;
//   - démarrage     : au moins un chantier « En cours » (ou en pause, terminé) ;
//   - fin           : tous les chantiers terminés (au moins un, perdus exclus).
// Destinataire (Q10) : conseiller du bien, sinon conseiller de l'acquéreur
// (nom rapproché d'un compte par identifiantPourNom, la règle de la cloche
// Invest), sinon personne et le résumé le dit. Interrupteur en « Admins
// seulement » : seulement des administrateurs.
//
// POURQUOI UNE TÂCHE PLANIFIÉE : les statuts et le cycle de vie changent à
// plusieurs endroits de la Rénovation ; une détection côté serveur, à un seul
// endroit, les voit tous sans toucher à ces écrans.
//
// Écritures : UNIQUEMENT des lignes de invest_action_notifications (la cloche
// Invest ; pas de téléphone, comme les autres notifications Invest). Rien
// côté Rénovation. « Une seule fois » : clé posée dans action_id (et dans
// cle_etat + destinataire_id, protégés par l'index unique, quand la migration
// 20261203120000 est appliquée ; sinon on écrit sans ces colonnes, comme la
// cloche le fait déjà). Interrupteur coupé : rien n'est lu après lui.
// `&simulation=1` : liste ce qui serait envoyé, sans rien écrire.
// Créneaux : ceux du dispatcher (comme passerelles_abandons), ou
// `?job=passerelles_travaux` à la main.

const TABLE = "invest_action_notifications";

async function modules() {
  const [R, P] = await Promise.all([
    import("../../src/Invest/travauxRenovation.mjs"),
    import("../../src/Passerelles/passerellesInvestRenovation.mjs"),
  ]);
  return { R, P };
}

const colonneAbsente = (e) => !!e && (e.code === "42703" || e.code === "PGRST204" || /destinataire_id|cle_etat/.test(String(e.message || "")));

async function runPasserellesTravaux(req, supabase) {
  const simulation = ["1", "true", "oui"].includes(String(req?.query?.simulation || "").toLowerCase());
  const { R, P } = await modules();

  const { data: cfg, error: errCfg } = await supabase.from("planning_config").select("value").eq("key", P.CLE_PASSERELLES).maybeSingle();
  if (errCfg) throw new Error(`réglage des passerelles illisible : ${errCfg.message}`);
  const position = P.lireInterrupteurPasserelles(cfg?.value ?? null).mode;
  if (position === "coupe") return { ok: true, ignore: "Passerelles coupées dans les Réglages : rien à faire." };

  const { data: operations, error: errOps } = await supabase.from("operations")
    .select("id, nom, archive_le, invest_bien_id, invest_client_id").not("invest_bien_id", "is", null).is("archive_le", null);
  if (errOps) throw new Error(`opérations transmises illisibles : ${errOps.message}`);
  if (!operations?.length) return { ok: true, simulation, position, operations_transmises: 0 };

  const opIds = operations.map((o) => o.id);
  const { data: chantiers, error: errCh } = await supabase.from("chantiers")
    .select("id, operation_id, nom, statut, archive_le").in("operation_id", opIds).is("archive_le", null);
  if (errCh) throw new Error(`chantiers : ${errCh.message}`);
  const chIds = (chantiers || []).map((c) => c.id);

  const bienIds = [...new Set(operations.map((o) => o.invest_bien_id))];
  const clientIds = [...new Set(operations.map((o) => o.invest_client_id).filter(Boolean))];
  const [rp, rcv, rb, rc, ru, rn] = await Promise.all([
    chIds.length ? supabase.from("phasages").select("chantier_id, meta:plan_travaux->meta").in("chantier_id", chIds) : Promise.resolve({ data: [] }),
    chIds.length ? supabase.from("chantier_cycle_vie").select("chantier_id, etape_id, etat").in("chantier_id", chIds).eq("etape_id", "devis_signe") : Promise.resolve({ data: [] }),
    supabase.from("invest_biens").select("id, adresse, ville, conseiller_profero").in("id", bienIds),
    clientIds.length ? supabase.from("invest_clients").select("id, conseiller").in("id", clientIds) : Promise.resolve({ data: [] }),
    supabase.from("utilisateurs").select("id, nom, email, role, actif"),
    supabase.from(TABLE).select("action_id").eq("source_module", R.SOURCE_NOTIFICATIONS_TRAVAUX),
  ]);
  for (const [nom, r] of [["phasages", rp], ["cycle de vie", rcv], ["biens Invest", rb], ["clients Invest", rc], ["utilisateurs", ru], [TABLE, rn]]) {
    if (r.error) throw new Error(`${nom} : ${r.error.message}`);
  }

  const phasages = (rp.data || []).map((p) => ({ chantier_id: p.chantier_id, plan_travaux: { meta: p.meta || null } }));
  const lignesCycleVie = {};
  for (const l of rcv.data || []) (lignesCycleVie[l.chantier_id] ||= []).push(l);

  const plan = R.planNotificationsTravaux({
    operations, chantiers: chantiers || [], phasages, lignesCycleVie,
    biens: rb.data || [], clients: rc.data || [], utilisateurs: ru.data || [],
    position, dejaEnvoyees: (rn.data || []).map((l) => l.action_id).filter(Boolean),
  });

  const resultat = {
    ok: true, simulation, position, operations_transmises: operations.length,
    a_envoyer: plan.aEnvoyer.length,
    sans_destinataire: plan.sansDestinataire.map((x) => ({ operation: x.operation.nom, evenement: x.evenement, message: x.message })),
    detail: [],
  };
  for (const x of plan.aEnvoyer) {
    const ligne = { operation: x.operation.nom, evenement: x.evenement, destinataire: x.destinataire.nom };
    if (simulation) { resultat.detail.push(ligne); continue; }
    let { error } = await supabase.from(TABLE).insert({ ...x.ligne, ...x.complement });
    if (error && colonneAbsente(error)) ({ error } = await supabase.from(TABLE).insert(x.ligne));
    // 23505 : déjà écrite (index unique destinataire_id + cle_etat) — rien de nouveau.
    ligne.ecrite = !error;
    if (error) ligne.error = error.code === "23505" ? "déjà notifiée" : error.message;
    resultat.detail.push(ligne);
  }
  return resultat;
}

module.exports = { runPasserellesTravaux };
