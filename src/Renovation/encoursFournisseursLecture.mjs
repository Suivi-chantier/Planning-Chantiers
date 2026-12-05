// ─────────────────────────────────────────────────────────────────────────────
// encoursFournisseursLecture — LES lectures de la page « Encours fournisseurs »
// (vue « Par échéance de paiement »), partagées entre le navigateur et le
// serveur (projet docs/projets/organisation-par-jour.md, tâche 14).
//
// Utilisées par (MÊME CHIFFRE = MÊME SERVICE) :
//   - la page « Encours fournisseurs » et le bloc du jour « Administratif
//     fournisseurs », via encoursFournisseursDonnees.js (client du navigateur) ;
//   - le mail du vendredi et la notification F2
//     (api/cron-encours-fournisseurs.js, client service du serveur).
// Requêtes déplacées À L'IDENTIQUE de encoursFournisseursDonnees.js (tâche 9) :
// mêmes tables, colonnes, filtres, limites. Aucun calcul ici : il est dans
// encoursFournisseursPageV1.mjs.
//
// Ce n'est PAS un module de calcul : il lit la base, avec le client Supabase
// passé en paramètre (il n'en crée aucun et n'importe pas celui du
// navigateur). Extension .mjs pour être chargé tel quel par Node
// (`await import()` depuis api/). Aucune horloge, aucune écriture.
//
// Tâche 11 du projet banque-et-factures : lit AUSSI les liens bancaires des
// factures de chantier (banque_liens_justificatifs), les débits liés et les
// noms des comptes, pour retirer de l'encours ce que la banque a déjà payé.
// Mêmes lectures pour la page, le bloc du jour et le mail (service du
// serveur). Côté navigateur, ces tables ne sont lisibles que par les
// administrateurs actifs : pour un autre rôle, la lecture rend 0 compte
// bancaire, `banque.lisible` vaut false et l'écran le dit (« paiements
// bancaires non pris en compte ») au lieu de compter ces factures comme
// payées ou non sans le signaler. Lecture bancaire en échec : `erreur`
// renseignée, comme pour les autres lectures (jamais un montant calculé sur
// des données incomplètes).
//
// Décision de François du 05/12/2026 : lit AUSSI la date de début du suivi
// bancaire (planning_config banque_debut_suivi_justificatifs, même requête que
// la page Banque, banqueDonnees.js) pour séparer les « à payer » d'échéance
// antérieure, invérifiables par la banque (encoursFournisseursPageV1.mjs,
// repartirEncoursSuivi). Lecture ratée : `debutSuivi.erreur` renseignée, rien
// n'est séparé et l'écran le dit (ce n'est pas une erreur bloquante : les
// montants eux-mêmes sont justes).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Les lectures de la page : les quatre lectures historiques en parallèle,
 * puis la banque (liens des factures, débits liés, comptes).
 * @param {object} client client Supabase (navigateur ou serveur)
 * @returns {Promise<{ fournisseurs: Array, commandes: Array, factures: Array, facturesBl: Array,
 *   banque: { lisible: boolean, liens: Array, mouvements: Array, comptes: Array }, erreur: string|null }>}
 *   tableaux (vides si la lecture a échoué — comportement de la page,
 *   inchangé) et `erreur` (message de la première lecture en échec, sinon
 *   null) pour qui doit la signaler.
 */
export async function lireDonneesEncoursFournisseurs(client) {
  const [fournRes, cRes, fRes, blRes] = await Promise.all([
    client.from("fournisseurs").select("id, nom, mode_paiement"),
    client.from("commandes")
      .select("id, fournisseur_id, fournisseur_nom, doc_type, doc_numero, montant_ht, date_doc, created_at, statut_facturation, source, lignes:commande_lignes(prix_total)")
      .is("facture_id", null).limit(5000),
    client.from("factures")
      .select("id, numero, fournisseur_id, fournisseur_nom, montant_ht, montant_ttc, nature, type_document, date_facture, date_echeance, created_at, statut")
      .neq("statut", "archivee")
      // Factures de frais généraux (tâche 6, banque-et-factures) : jamais dans
      // l'encours fournisseurs, réservé aux chantiers (décision de François du
      // 02/12/2026).
      .neq("nature", "frais_generaux").limit(2000),
    client.from("facture_bl").select("facture_id, commande_id, bl_numero, montant_ht, statut").limit(10000),
  ]);
  const banque = await lireBanqueEncours(client);
  const debutSuivi = await lireDebutSuiviEncours(client);
  const erreur = [fournRes, cRes, fRes, blRes].map((r) => r?.error).find(Boolean);
  const message = erreur ? (erreur.message || String(erreur)) : banque.erreur ? `paiements bancaires illisibles (${banque.erreur})` : null;
  return {
    fournisseurs: fournRes?.data || [],
    commandes: cRes?.data || [],
    factures: fRes?.data || [],
    facturesBl: blRes?.data || [],
    banque: { lisible: banque.lisible, liens: banque.liens, mouvements: banque.mouvements, comptes: banque.comptes },
    debutSuivi,
    erreur: message,
  };
}

/**
 * Date de début du suivi bancaire (valeur brute, lue par suiviBancaireEncours
 * de encoursFournisseursPageV1.mjs). Rend { valeur, erreur }.
 */
export async function lireDebutSuiviEncours(client) {
  try {
    const { data, error } = await client.from("planning_config").select("value").eq("key", "banque_debut_suivi_justificatifs").maybeSingle();
    if (error) return { valeur: null, erreur: error.message || String(error) };
    return { valeur: data?.value ?? null, erreur: null };
  } catch (e) {
    return { valeur: null, erreur: e?.message || String(e) };
  }
}

/**
 * Liens bancaires des factures, débits liés et comptes (tâche 11).
 * `lisible` : au moins un compte bancaire visible (sinon la banque est
 * fermée à ce lecteur, ou pas encore connectée : rien n'est retiré de
 * l'encours, et l'écran le signale).
 */
export async function lireBanqueEncours(client) {
  const vide = { lisible: false, liens: [], mouvements: [], comptes: [], erreur: null };
  const [comptesRes, liensRes] = await Promise.all([
    client.from("comptes_bancaires").select("id, nom"),
    client.from("banque_liens_justificatifs")
      .select("qonto_transaction_id, facture_id, commande_id, montant_affecte, ecart_accepte, motif_ecart")
      .limit(10000),
  ]);
  const e1 = comptesRes?.error || liensRes?.error;
  if (e1) return { ...vide, erreur: e1.message || String(e1) };
  const comptes = comptesRes?.data || [];
  if (!comptes.length) return vide;
  // Liens des factures seulement (les tickets de chantier ne sont pas des factures de l'encours).
  const liens = (liensRes?.data || []).filter((l) => l.facture_id);
  const ids = [...new Set(liens.map((l) => l.qonto_transaction_id).filter(Boolean))];
  const mouvements = [];
  for (let i = 0; i < ids.length; i += 200) {
    const r = await client.from("transactions_bancaires")
      .select("qonto_transaction_id, compte_id, settled_at, emitted_at, montant, sens")
      .in("qonto_transaction_id", ids.slice(i, i + 200));
    if (r?.error) return { ...vide, erreur: r.error.message || String(r.error) };
    mouvements.push(...(r?.data || []));
  }
  return { lisible: true, liens, mouvements, comptes, erreur: null };
}
