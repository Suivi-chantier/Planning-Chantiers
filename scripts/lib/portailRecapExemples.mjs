// scripts/lib/portailRecapExemples.mjs — trois semaines types du récapitulatif hebdomadaire (projet
// portail-client-invest, tâche 14) : semaine chargée, semaine légère, semaine sans nouveauté.
// Exemple issu des tests, données fictives : « Alice Exemple », conseillère « Camille Exemple »,
// 06 00 00 00 00, projets « fictifs ». Aucune donnée réelle. Utilisé par
// scripts/verif-portail-recap-hebdo.mjs et scripts/apercu-portail-recap-hebdo.mjs.

/** Vendredi 18/12/2026 à 16 h 05, heure de Paris (créneau proposé). */
export const MAINTENANT = "2026-12-18T15:05:00Z";

const CONSEILLER = [{ nom_complet: "Camille Exemple", telephone: "06 00 00 00 00", whatsapp: "33600000000", lien_rdv: "https://calendar.app.google/exemple-fictif" }];
const base = (x) => ({
  compte_portail: true, auth_user_id: "00000000-0000-0000-0000-00000000f1c7",
  client: { prenom: "Alice", nom: "Exemple" }, dossiers: [{ id: "d1", statut: "actif" }], etapes: [], taches: [], documents: [],
  evenements: [], conseiller: CONSEILLER, propositions: [], messages: [], pieces_demandees: [], depots: [], ...x,
});

export const EXEMPLES_RECAP = Object.freeze([
  {
    id: "1-semaine-chargee",
    libelle: "Semaine chargée : étape terminée, nouvelle étape, proposition à laquelle répondre, messages, documents, pièces demandées",
    donnees: base({
      etapes: [
        { id: "e1", dossier_id: "d1", etape: "strategie", statut: "terminee", date_debut: "2026-11-20", date_fin: "2026-12-15", client_doit_agir: false },
        { id: "e2", dossier_id: "d1", etape: "recherche", statut: "en_cours", date_debut: "2026-12-15", date_fin: null, client_doit_agir: false },
        { id: "e3", dossier_id: "d1", etape: "financement", statut: "a_venir", date_debut: null, date_fin: null, client_doit_agir: false },
      ],
      taches: [{ id: "t1", dossier_id: "d1", status: "a_faire", due_date: "2026-12-23" }],
      documents: [{ id: "doc1", partage_le: "2026-12-16T10:00:00Z" }, { id: "doc2", partage_le: "2026-12-17T10:00:00Z" }],
      evenements: [{ id: "ev1", survenu_le: "2026-12-15T09:00:00Z" }],
      propositions: [{ id: "p1", envoye_le: "2026-12-17T14:00:00Z", titre: "Immeuble de rapport fictif", ville: "Villefictive", repondre_avant: "2026-12-20T14:00:00Z", etat_reponse: "en_attente" }],
      messages: [
        { id: "m1", envoye_le: "2026-12-16T08:00:00Z", auteur: "profero", lu_client_le: null },
        { id: "m2", envoye_le: "2026-12-17T08:00:00Z", auteur: "profero", lu_client_le: null },
        { id: "m3", envoye_le: "2026-12-16T09:00:00Z", auteur: "client", lu_client_le: null },
      ],
      pieces_demandees: [{ id: "avis_imposition" }, { id: "bulletins_salaire" }],
      depots: [{ piece_cle: "bulletins_salaire", statut: "refuse" }],
    }),
    precedent: { pieces: [], taches: [] },
    attendu: "envoyer",
  },
  {
    id: "2-semaine-legere",
    libelle: "Semaine légère : un document partagé, rien à faire pour le client",
    donnees: base({
      etapes: [{ id: "e2", dossier_id: "d1", etape: "recherche", statut: "en_cours", date_debut: "2026-11-02", date_fin: null, client_doit_agir: false }],
      documents: [{ id: "doc3", partage_le: "2026-12-14T10:00:00Z" }, { id: "doc-ancien", partage_le: "2026-11-30T10:00:00Z" }],
    }),
    precedent: { pieces: [], taches: [] },
    attendu: "envoyer",
  },
  {
    id: "3-sans-nouveaute",
    libelle: "Semaine sans nouveauté : pièce et action déjà signalées, message déjà lu → aucun e-mail",
    donnees: base({
      etapes: [{ id: "e2", dossier_id: "d1", etape: "recherche", statut: "en_cours", date_debut: "2026-11-02", date_fin: null, client_doit_agir: false }],
      taches: [{ id: "t1", dossier_id: "d1", status: "a_faire", due_date: "2026-12-23" }],
      messages: [{ id: "m1", envoye_le: "2026-12-16T08:00:00Z", auteur: "profero", lu_client_le: "2026-12-16T09:00:00Z" }],
      pieces_demandees: [{ id: "avis_imposition" }],
      documents: [{ id: "doc-ancien", partage_le: "2026-11-30T10:00:00Z" }],
    }),
    precedent: { pieces: ["avis_imposition"], taches: ["t1"] },
    attendu: "rien_a_dire",
  },
]);

/** Lignes du journal (fiche client du bureau), une par état : exemple issu des tests, données fictives. */
export const LIGNES_JOURNAL = Object.freeze({
  rien_a_dire: { semaine: "2026-W51", statut: "rien_a_dire", motif: "aucune nouveauté cette semaine : aucun e-mail", sujet: null, destinataire: null, cree_le: "2026-12-18T15:05:02Z", maj_le: "2026-12-18T15:05:02Z", envoye_le: null },
  envoye: { semaine: "2026-W51", statut: "envoye", motif: null, sujet: "Votre semaine avec Profero Invest", destinataire: "alice.exemple@exemple-fictif.fr", cree_le: "2026-12-18T15:05:02Z", maj_le: "2026-12-18T15:05:04Z", envoye_le: "2026-12-18T15:05:04Z" },
  bloque: { semaine: "2026-W51", statut: "bloque", motif: "envoi réel pas encore autorisé", sujet: "Votre semaine avec Profero Invest", destinataire: "alice.exemple@exemple-fictif.fr", cree_le: "2026-12-18T15:05:02Z", maj_le: "2026-12-18T15:05:02Z", envoye_le: null },
  erreur: { semaine: "2026-W51", statut: "erreur", motif: "lecture impossible : propositions", sujet: null, destinataire: null, cree_le: "2026-12-18T15:05:02Z", maj_le: "2026-12-18T15:05:02Z", envoye_le: null },
  en_cours: { semaine: "2026-W51", statut: "en_cours", motif: null, sujet: "Votre semaine avec Profero Invest", destinataire: "alice.exemple@exemple-fictif.fr", cree_le: "2026-12-18T15:05:02Z", maj_le: "2026-12-18T15:05:03Z", envoye_le: null },
});

// ─── Lancement, tâche 4m (règle de Matthieu du 18/12/2026) : semaine sans nouveauté → l'actualité de la semaine ───
// Exemple issu des tests, données fictives : articles inventés (« fictif »), aucune vraie actualité.
/** Lignes d'articles telles que la fonction Edge les lit (statut « valide », les plus récents d'abord). */
export const ARTICLES_EXEMPLE = Object.freeze([
  { id: "art-1", edition: "2026-12-17", sujet: "marche", titre: "Loyers fictifs : un indice en hausse au troisième trimestre", chapo: "Selon une source officielle fictive, l'indice fictif progresse de 1 % sur un an. Deuxième phrase de l'exemple, pour vérifier le résumé court qui ne coupe jamais un mot au milieu d'une phrase trop longue.", statut: "valide", decide_le: "2026-12-17T09:44:00Z" },
  { id: "art-2", edition: "2026-12-17", sujet: "fiscalite", titre: "Fiscalité fictive : un barème actualisé pour 2027", chapo: "L'administration fictive publie un barème actualisé.", statut: "valide", decide_le: "2026-12-17T09:40:00Z" },
  { id: "art-3", edition: "2026-12-16", sujet: "lois", titre: "Logement fictif : un arrêté publié au Journal officiel", chapo: "Un arrêté fictif modifie une méthode de calcul.", statut: "valide", decide_le: "2026-12-16T07:50:00Z" },
  { id: "art-4", edition: "2026-12-15", sujet: "taux", titre: "Taux fictifs : stabilité en novembre", chapo: "Les taux fictifs restent stables.", statut: "valide", decide_le: "2026-12-15T08:40:00Z" },
  { id: "art-ancien", edition: "2026-12-10", sujet: "marche", titre: "Article fictif de la semaine précédente", chapo: "Déjà présenté.", statut: "valide", decide_le: "2026-12-10T08:00:00Z" },
]);
/** Semaine sans nouveauté (cas 3) avec actualités : e-mail « L'actualité de la semaine ». */
export const EXEMPLE_ACTUALITES = Object.freeze({
  id: "4-sans-nouveaute-actualites",
  libelle: "Semaine sans nouveauté sur le dossier, articles validés publiés pendant la semaine → l'actualité de la semaine",
  donnees: EXEMPLES_RECAP[2].donnees,
  precedent: EXEMPLES_RECAP[2].precedent,
  reglage: { visible_clients: true },
  articles: ARTICLES_EXEMPLE,
});
