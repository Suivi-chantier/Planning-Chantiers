// DONNÉES FICTIVES — exemple issu des tests, aucun nom réel.
const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const ts = (n) => new Date(Date.now() + n * 86400000).toISOString();
const U = [
  { id: "u-matthieu", nom: "Matthieu", email: "matthieu@exemple.fr" },
  { id: "u-tom", nom: "Tom", email: "tom@exemple.fr" },
  { id: "u-camille", nom: "Camille", email: "camille@exemple.fr" },
];
const clients = [
  // Clients avec Dossier Invest
  { id: "c1", prenom: "Julien", nom: "Exemple-Martin", statut: "Actif", budget: 320000, created_at: ts(-90), conseiller: "Matthieu" },
  { id: "c2", prenom: "Sophie", nom: "Fictif-Bernard", statut: "Actif", budget: 450000, created_at: ts(-80), conseiller: "Tom" },
  { id: "c3", prenom: "Karim", nom: "Démo-Lefèvre", statut: "Actif", budget: 210000, created_at: ts(-70), conseiller: "Matthieu" },
  { id: "c4", prenom: "Claire", nom: "Test-Moreau", statut: "Actif", budget: 600000, created_at: ts(-60), conseiller: "Camille" },
  { id: "c5", prenom: "Nicolas", nom: "Exemple-Petit", statut: "Actif", budget: 280000, created_at: ts(-50), conseiller: "Matthieu" },
  { id: "c6", prenom: "Laura", nom: "Fictif-Roux", statut: "Actif", budget: 390000, created_at: ts(-40), conseiller: "Tom" },
  // Client actif sans dossier
  { id: "c7", prenom: "Pierre", nom: "Démo-Fournier", statut: "Actif", date_signature: d(-20), created_at: ts(-30), conseiller: "Matthieu" },
  // Prospects saisis au CRM
  { id: "p1", prenom: "Émilie", nom: "Test-Girard", statut: "Prospect chaud", horizon: "Urgent", capacite_emprunt: 250000, motivation: "Très motivée", email: "e@ex.fr", telephone: "0600000000", source: "Recommandation", objectif: "Locatif meublé", date_dernier_contact: d(-12), created_at: ts(-20), conseiller: "Matthieu" },
  { id: "p2", prenom: "Thomas", nom: "Exemple-Bonnet", statut: "Prospect", horizon: "6 mois", budget: 150000, email: "t@ex.fr", source: "Site web", prochaine_action: "Rappeler pour qualifier le budget", date_prochaine_action: d(-2), date_dernier_contact: d(-8), created_at: ts(-15), conseiller: "Matthieu" },
  { id: "p3", prenom: "Inès", nom: "Fictif-Lambert", statut: "Prospect", horizon: "3 mois", budget: 200000, telephone: "0600000001", source: "Salon", prochaine_action: "Envoyer la plaquette", date_prochaine_action: d(4), date_dernier_contact: d(-3), created_at: ts(-6), conseiller: "Tom" },
];
const prospects = [
  { id: "pp1", prenom: "Marc", nom: "Démo-Faure", statut: "Nouveau", source: "Facebook", created_at: ts(-2) },
  { id: "pp2", prenom: "Aurélie", nom: "Test-Mercier", statut: "Qualifié", budget: 180000, telephone: "0600000002", prochaine_action: "Premier rendez-vous", date_prochaine_action: d(2), date_dernier_contact: d(-1), conseiller: "Camille", created_at: ts(-4) },
  { id: "pp3", prenom: "Hugo", nom: "Exemple-Blanc", statut: "Relance", budget: 120000, email: "h@ex.fr", prochaine_action: "Relance mail", date_prochaine_action: d(-5), date_dernier_contact: d(-15), conseiller: "Matthieu", created_at: ts(-25) },
  { id: "pp4", prenom: "Sarah", nom: "Fictif-Garnier", statut: "Prospect", budget: 300000, email: "s@ex.fr", telephone: "0600000003", prochaine_action: "Rendez-vous découverte", date_prochaine_action: d(9), date_dernier_contact: d(-2), conseiller: "Tom", created_at: ts(-3) },
];
const dossiers = [
  { id: "d1", client_id: "c1", reference: "INV-2026-014", libelle: "Acquisition locatif", statut: "actif", conseiller_id: "u-matthieu", created_at: ts(-60) },
  { id: "d2", client_id: "c2", reference: "INV-2026-017", libelle: "Immeuble de rapport", statut: "actif", conseiller_id: "u-tom", created_at: ts(-55) },
  { id: "d3", client_id: "c3", reference: "INV-2026-019", libelle: "Premier investissement", statut: "actif", conseiller_id: "u-matthieu", created_at: ts(-50) },
  { id: "d4", client_id: "c4", reference: "INV-2026-021", libelle: "Colocation", statut: "actif", conseiller_id: "u-camille", created_at: ts(-45) },
  { id: "d5", client_id: "c5", reference: "INV-2026-023", libelle: "Locatif nu", statut: "actif", conseiller_id: "u-matthieu", created_at: ts(-30) },
  { id: "d6", client_id: "c6", reference: "INV-2026-025", libelle: "Division", statut: "actif", conseiller_id: "u-tom", created_at: ts(-20) },
];
let n = 0;
const et = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, updated_at: ts(-3), ...extra });
const etapes = [
  et("d1", "signature", "terminee"), et("d1", "collecte", "terminee"), et("d1", "analyse", "terminee"),
  et("d1", "financement", "en_attente", { balle: "banque", balle_tiers_libelle: "Banque Exemple", prochaine_action: "Relancer la banque pour l'accord de principe", echeance: d(-3) }),
  et("d2", "signature", "terminee"),
  et("d2", "acquisition", "en_cours", { balle: "notaire", balle_tiers_libelle: "Étude Fictive", prochaine_action: "Obtenir la date de signature", echeance: d(5) }),
  et("d3", "signature", "terminee"),
  et("d3", "collecte", "bloquee", { balle: "client", blocage_motif: "avis d'imposition manquant", bloquee_depuis: d(-9) }),
  et("d4", "signature", "terminee"),
  et("d4", "recherche", "en_cours", { balle: "profero", balle_utilisateur_id: "u-camille", prochaine_action: "Sélectionner 3 biens à présenter", echeance: d(3) }),
  et("d5", "signature", "terminee"),
  et("d5", "strategie", "en_cours", { balle: "profero", balle_utilisateur_id: "u-matthieu", prochaine_action: "Présenter la stratégie au client", echeance: d(0) }),
  et("d6", "signature", "terminee"),
  et("d6", "analyse", "en_cours", { balle: "profero", balle_utilisateur_id: "u-tom", updated_at: ts(-26) }),
];
const biens = [
  { id: "b1", adresse: "12 rue Fictive", ville: "Ville-Exemple", statut: "Offre à faire", prix_vente: 185000, prix_travaux: 40000, rendement_brut: 7.8, conseiller_profero: "Matthieu", created_at: ts(-10) },
  { id: "b2", adresse: "4 avenue Démo", ville: "Bourg-Test", statut: "À analyser", prix_vente: 142000, prix_travaux: 25000, rendement_brut: 8.4, created_at: ts(-6) },
  { id: "b3", adresse: "28 place Exemple", ville: "Ville-Exemple", statut: "À visiter", prix_vente: 230000, date_relance: d(2), conseiller_profero: "Tom", created_at: ts(-8) },
  { id: "b4", adresse: "9 impasse Fictive", ville: "Port-Démo", statut: "Proposé à client", prix_vente: 310000, date_relance: d(-1), conseiller_profero: "Matthieu", created_at: ts(-14) },
  { id: "b5", ville: "Bourg-Test", statut: "Nouveau", prix_vente: 99000, created_at: ts(-1) },
  { id: "b6", adresse: "3 rue Exemple", ville: "Port-Démo", statut: "À trier", prix_vente: 175000, date_relance: d(12), conseiller_profero: "Camille", created_at: ts(-4) },
];
const actions = [
  { id: "a1", client_id: "c3", dossier_id: "d3", etape: "collecte", action_title: "Récupérer l'avis d'imposition", responsable: "Matthieu", due_date: d(-4), status: "a_faire" },
  { id: "a2", action_title: "Mettre à jour la grille d'honoraires", responsable: "Camille", due_date: d(6), status: "a_faire" },
  { id: "a3", action_title: "Préparer la réunion partenaires banques", responsable: "Tom", due_date: d(-1), status: "en_cours" },
];
export const FIXTURES = {
  invest_clients: clients, invest_prospects: prospects, invest_biens: biens,
  invest_dossiers: dossiers, invest_dossier_etapes: etapes, utilisateurs: U,
  invest_mission_actions: actions, invest_propositions: [], invest_planning: [],
  invest_action_notifications: [], invest_suivi_financier: [],
  invest_morning_routine_items: [
    { routine_date: d(0), step_key: "priorite", item_id: "0", item_label: "Boucler l'offre rue Fictive", responsable: "Matthieu", due_date: d(0), comment: "Offre envoyée avant 17 h", created_at: ts(0) },
  ],
  planning_config: [],
};
