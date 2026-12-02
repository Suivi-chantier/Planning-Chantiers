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
const NOMS = [
  ["Marc","Démo-Faure","nouveau","Instagram","",0,null,-2,"Camille"],
  ["Aurélie","Test-Mercier","contact","Site internet","Créer du patrimoine",180000,2,-4,"Camille"],
  ["Hugo","Exemple-Blanc","relance_1","Site internet","Cash-flow",120000,-5,-25,"Matthieu"],
  ["Sarah","Fictif-Garnier","rdv","Recommandation","Préparer la retraite",300000,9,-3,"Tom"],
  ["Lucas","Démo-Chevalier","nouveau","Fluidify","",0,0,-1,"Matthieu"],
  ["Chloé","Test-Robin","contact","LinkedIn","Optimisation fiscale",250000,1,-9,"Tom"],
  ["Antoine","Exemple-Gauthier","relance","Partenaire","Investir à distance",200000,-1,-30,"Matthieu"],
  ["Manon","Fictif-Perrin","relance_2","Congrès UPI","Cash-flow",150000,-8,-45,"Camille"],
  ["Julie","Démo-Morel","proposition","Recommandation","Créer du patrimoine",400000,3,-20,"Matthieu"],
  ["Romain","Test-Fontaine","rdv","Bouche-à-oreille","Achat-revente",220000,0,-12,"Tom"],
  ["Camille","Exemple-Rousseau","proposition","Site internet","Cash-flow",280000,-2,-35,"Matthieu"],
  ["Paul","Fictif-Vincent","signe","Recommandation","Créer du patrimoine",350000,null,-60,"Matthieu"],
  ["Léa","Démo-Muller","signe","Partenaire","Préparer la retraite",500000,null,-75,"Tom"],
  ["Thomas","Test-Lefort","perdu","Instagram","Projet à définir",90000,null,-50,"Camille"],
  ["Nina","Exemple-Henry","nouveau","Site internet","",0,null,-6,""],
  ["Yanis","Fictif-Masson","contact","Prospection directe","Cash-flow",160000,4,-14,"Camille"],
];
const ACT = { nouveau:"Appeler", contact:"Programmer un RDV", relance:"Appeler", relance_1:"Envoyer un message", relance_2:"Appeler", rdv:"Envoyer une proposition", proposition:"Relancer la proposition" };
const tousProspects = NOMS.map(([prenom, nom, statut, source, objectif, budget, next, cree, resp], i) => ({
  id: "pp" + (i + 1), prenom, nom, statut, source, objectif, budget_global: budget || null,
  zone_recherche: ["Ville-Exemple", "Bourg-Test", "Port-Démo"][i % 3],
  telephone: i % 4 === 3 ? "" : "06 00 00 00 " + String(10 + i), email: i % 5 === 4 ? "" : `contact${i}@exemple.fr`,
  responsable: resp, conseiller: resp, prochaine_action: next === null ? "" : (ACT[statut] || ""),
  date_prochaine_action: next === null ? null : d(next), date_rdv: statut === "rdv" ? d(next) : null,
  honoraires_estimes_ht: budget ? Math.round(budget * 0.03) : null, commentaire: i % 3 === 0 ? "Souhaite un premier investissement locatif." : "",
  created_at: ts(cree), updated_at: ts(Math.min(-1, cree + 5)), is_deleted: false, donnees: {},
}));
// Le Tableau de bord garde ses 4 prospects d'origine (cohérence avec ses maquettes) ;
// la page Prospection (?prosp=1) reçoit la liste complète.
const PROSP = typeof location !== "undefined" && location.search.includes("prosp=1");
const DASH_IDS = { pp1: { statut: "Nouveau", source: "Facebook" }, pp2: { statut: "Qualifié" }, pp3: { statut: "Relance" }, pp4: { statut: "Prospect" } };
const prospects = PROSP ? tousProspects : tousProspects.slice(0, 4).map(p => ({ ...p, ...DASH_IDS[p.id] }));
const prospectActions = [
  { id: "x1", prospect_id: "pp9", type_action: "appel", resume: "Appel : proposition reçue, réfléchit avec son conjoint.", date_action: ts(-3), auteur: "Matthieu" },
  { id: "x2", prospect_id: "pp9", type_action: "email", resume: "Envoi de la proposition d'accompagnement.", date_action: ts(-8), auteur: "Matthieu" },
  { id: "x3", prospect_id: "pp9", type_action: "rdv", resume: "Rendez-vous découverte : budget 400 k€, objectif patrimoine.", date_action: ts(-15), auteur: "Matthieu" },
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
const etapesBase = [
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
// Comme en base : chaque dossier a ses 11 étapes (terminées avant l'étape active, à venir après).
const ORDRE = ["signature","collecte","documents","analyse","strategie","recherche","opportunites","financement","structuration","acquisition","suivi"];
const etapes = dossiers.flatMap(dd => {
  const siennes = etapesBase.filter(e => e.dossier_id === dd.id);
  const actives = siennes.filter(e => !["terminee"].includes(e.statut)).map(e => ORDRE.indexOf(e.etape));
  const premiere = Math.min(...actives);
  return ORDRE.map((cle, i) => siennes.find(e => e.etape === cle) || et(dd.id, cle, i < premiere ? "terminee" : "a_venir"));
});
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
  { id: "a2", client_id: "c4", dossier_id: "d4", etape: "recherche", action_title: "Mettre à jour la grille d'honoraires", responsable: "Camille", due_date: d(6), status: "a_faire" },
  { id: "a3", client_id: "c2", dossier_id: "d2", etape: "acquisition", action_title: "Préparer la réunion partenaires banques", responsable: "Tom", due_date: d(-1), status: "en_cours" },
];
// Page CRM (?crm=1) : quelques clients de plus, des notes et un historique.
const CRM = typeof location !== "undefined" && location.search.includes("crm=1");
const clientsCrm = [
  { id: "c8", prenom: "Élodie", nom: "Test-Garnier", statut: "Prospect", budget: 190000, created_at: ts(-10), conseiller: "Camille", email: "elodie@exemple.fr", telephone: "06 00 00 00 40" },
  { id: "c9", prenom: "Bruno", nom: "Exemple-Lacroix", statut: "Terminé", budget: 260000, date_signature: d(-300), created_at: ts(-320), conseiller: "Matthieu" },
];
const typesMission = { d1: "accompagnement_acquisition", d2: "accompagnement_acquisition", d3: "audit_patrimonial", d4: "accompagnement_acquisition", d5: "conseil", d6: "accompagnement_acquisition" };
dossiers.forEach((x, i) => { x.type_mission = typesMission[x.id]; x.date_ouverture = x.created_at.slice(0, 10); });
const notes = [
  { id: "n1", client_id: "c1", type: "appel", date: d(-2), created_at: ts(-2), contenu: "Appel à la banque : dossier complet, réponse attendue sous 48 h.", auteur: "Matthieu" },
  { id: "n2", client_id: "c1", type: "rdv", date: d(-12), created_at: ts(-12), contenu: "RDV signature du mandat de recherche.", auteur: "Matthieu" },
  { id: "n3", client_id: "c1", type: "email", date: d(-20), created_at: ts(-20), contenu: "Envoi de la sélection de 3 biens.", auteur: "Matthieu" },
  { id: "n4", client_id: "c3", type: "appel", date: d(-9), created_at: ts(-9), contenu: "Relance pour l'avis d'imposition.", auteur: "Matthieu" },
];
const evenements = [
  { id: "v1", client_id: "c1", dossier_id: "d1", ordre: 3, survenu_le: ts(-3), type: "etape", resume: "Financement : balle à la Banque Exemple", auteur_libelle: "Matthieu" },
  { id: "v2", client_id: "c1", dossier_id: "d1", ordre: 2, survenu_le: ts(-15), type: "etape", resume: "Analyse terminée", auteur_libelle: "Matthieu" },
  { id: "v3", client_id: "c1", dossier_id: "d1", ordre: 1, survenu_le: ts(-60), type: "creation", resume: "Dossier ouvert", auteur_libelle: "Matthieu" },
];
// Sourcing : annonces fictives, recherches enregistrées, journal de collecte.
const ANN = [
  ["Immeuble de 3 lots à rénover", "Ville-Exemple", "49000", 245000, 180, 7, "immeuble", "leboncoin_direct", 86, "A+", "a_analyser", "particulier"],
  ["Maison de ville avec dépendance", "Bourg-Test", "49100", 168000, 120, 5, "maison", "seloger_direct", 78, "A", "interessant", "agence"],
  ["Appartement T3 travaux", "Port-Démo", "49300", 98000, 64, 3, "appartement", "leboncoin_direct", 71, "A", "a_contacter", "particulier"],
  ["Plateau à aménager centre-ville", "Ville-Exemple", "49000", 135000, 150, 1, "local", "seloger_direct", 63, "B", "nouveau", "agence"],
  ["Maison 4 chambres, division possible", "Bourg-Test", "49100", 210000, 140, 6, "maison", "leboncoin_direct", 62, "B", "contacte", "particulier"],
  ["T2 lumineux proche gare", "Port-Démo", "49300", 115000, 45, 2, "appartement", "seloger_direct", 48, "C", "nouveau", "agence"],
  ["Studio étudiant", "Ville-Exemple", "49000", 72000, 22, 1, "appartement", "leboncoin_direct", 35, "C", "non_retenu", "agence"],
  ["Longère à restaurer", "Village-Fictif", "49500", 89000, 160, 5, "maison", "url_manual", 58, "B", "visite_a_prevoir", "particulier"],
  ["Immeuble mixte commerce + 2 logements", "Ville-Exemple", "49000", 320000, 210, 8, "immeuble", "seloger_direct", 79, "A", "offre_envisageable", "agence"],
  ["Maison plain-pied", "Village-Fictif", "49500", 159000, 95, 4, "maison", "leboncoin_direct", 29, "D", "nouveau", "particulier"],
];
const sourcingAnnonces = ANN.map(([titre, ville, cp, prix, surf, pieces, type, source, score, cat, statut, vend], i) => ({
  id: "s" + (i + 1), titre, ville, code_postal: cp, prix, surface_m2: surf, prix_m2: Math.round(prix / surf), nb_pieces: pieces, type_bien: type,
  source, source_url: "https://exemple.fr/annonce-" + (i + 1), score_opportunite: score, categorie: cat, statut, vendeur_type: vend,
  description: "Annonce fictive pour la maquette.", is_archived: false, created_at: ts(-i), premiere_detection: ts(-i - 1), url_photo: null, data: {},
}));
const sourcingCriteres = [
  { id: "k1", nom: "Immeubles Ville-Exemple", actif: true, source: "multi_sources", zones: ["Ville-Exemple"], types_biens: ["immeuble"], prix_min: 150000, prix_max: 400000, surface_min: 120, surface_max: null, pieces_min: 4, mots_cles_inclus: ["à rénover", "division"], mots_cles_exclus: ["viager"], vendeur_type: "tous", created_at: ts(-40) },
  { id: "k2", nom: "Petites surfaces Port-Démo", actif: true, source: "leboncoin_direct", zones: ["Port-Démo"], types_biens: ["appartement"], prix_min: 50000, prix_max: 130000, surface_min: 20, surface_max: 70, pieces_min: 1, mots_cles_inclus: ["travaux"], mots_cles_exclus: [], vendeur_type: "particulier", created_at: ts(-30) },
  { id: "k3", nom: "Maisons Bourg-Test", actif: false, source: "seloger_direct", zones: ["Bourg-Test", "Village-Fictif"], types_biens: ["maison"], prix_min: 80000, prix_max: 220000, surface_min: 90, surface_max: null, pieces_min: 4, mots_cles_inclus: ["dépendance"], mots_cles_exclus: ["viager"], vendeur_type: "tous", created_at: ts(-20) },
];
const sourcingLogs = [
  { id: "l1", source: "leboncoin_direct", statut: "succes", nb_detectees: 14, nb_nouvelles: 3, message: "Collecte terminée", created_at: ts(-0.2) },
  { id: "l2", source: "seloger_direct", statut: "succes", nb_detectees: 9, nb_nouvelles: 2, message: "Collecte terminée", created_at: ts(-1) },
  { id: "l3", source: "seloger_direct", statut: "erreur", nb_detectees: 0, nb_nouvelles: 0, message: "Portail indisponible", created_at: ts(-2) },
];
// Page Biens (?biens=1) : stock plus fourni.
const BIENS = typeof location !== "undefined" && location.search.includes("biens=1");
const biensStock = [
  ["b1","12 rue Fictive","Ville-Exemple","49000","Offre à faire",185000,40000,7.8,120,"Agence Démo","M. Exemple",d(1),"Matthieu",47.47,-0.55],
  ["b2","4 avenue Démo","Bourg-Test","49100","À analyser",142000,25000,8.4,210,"Particulier","Mme Fictive",null,"",47.49,-0.60],
  ["b3","28 place Exemple","Ville-Exemple","49000","Visite programmée",230000,55000,6.9,-40,"Agence Test","M. Démo",d(2),"Tom",47.46,-0.54],
  ["b4","9 impasse Fictive","Port-Démo","49300","Proposé à un client",310000,60000,7.2,85,"Agence Démo","Mme Exemple",d(-1),"Matthieu",47.06,-0.88],
  ["b5","","Bourg-Test","49100","À analyser",99000,null,null,null,"","",null,"",null,null],
  ["b6","3 rue Exemple","Port-Démo","49300","Agent contacté",175000,30000,7.5,60,"Agence Fictive","M. Test",d(12),"Camille",47.07,-0.87],
  ["b7","15 chemin Démo","Village-Fictif","49500","Visité",128000,45000,8.9,150,"Particulier","M. Fictif",d(-4),"Tom",47.20,-0.70],
  ["b8","7 boulevard Test","Ville-Exemple","49000","Offre envoyée",265000,35000,6.4,-20,"Agence Test","Mme Démo",d(3),"Matthieu",47.48,-0.56],
  ["b9","2 allée Fictive","Bourg-Test","49100","Abandonné",150000,20000,5.1,-90,"Agence Démo","M. Exemple",null,"Camille",47.50,-0.61],
].map(([id,adresse,ville,cp,statut,prix,trav,rend,cf,agence,inter,relance,cons,lat,lng],i)=>({ id, adresse, ville, code_postal:cp, statut, prix_vente:prix, prix_travaux:trav,
  cout_total: prix && trav ? Math.round((prix+trav)*1.08) : null, rendement_brut:rend, cashflow_estime:cf, agence, interlocuteur:inter, telephone_interlocuteur: inter ? "06 00 00 00 5"+i : "",
  date_relance:relance, conseiller_profero:cons, latitude:lat, longitude:lng, reference_interne:"B-2026-0"+(10+i), created_at: ts(-3*i-1), updated_at: ts(-i), visite_data:{} }));
// Opportunités investisseurs (fictives). Format « à plat » : indicateurs dans donnees.
const OPP = [
  ["o1","OPP-2026-001","b1","locatif","en_commercialisation",{investissementGlobal:243000,rentabiliteNette:5.9,cashflowMensuel:120,honoraires:9000},"u-matthieu",3,1],
  ["o2","OPP-2026-002","b4","locatif","reservee",{investissementGlobal:399600,rentabiliteNette:5.1,cashflowMensuel:85,honoraires:12000},"u-matthieu",5,0],
  ["o3","OPP-2026-003","b7","division","validee",{investissementGlobal:186840,rentabiliteNette:6.8,cashflowMensuel:150,honoraires:8000},"u-tom",0,0],
  ["o4","OPP-2026-004","b8","achat_revente","en_attente_validation",null,"u-matthieu",0,0],
  ["o5","OPP-2026-005","b6","locatif","en_preparation",null,"u-camille",0,0],
  ["o6","OPP-2026-006","b3","patrimonial","a_preparer",null,null,0,0],
  ["o7","OPP-2026-007","b2","achat_revente","en_commercialisation",{investissementGlobal:180360,margePct:14.5,cashflowMensuel:null,honoraires:7000},"u-tom",2,2],
];
const opportunites = OPP.map(([id,ref,bien,strat,statut,d,cons,nbi,nbd],i)=>({ id, reference:ref, bien_id:bien, strategie:strat, statut, consultant_id:cons,
  version_courante_id: d ? "v"+id : null, a_actualiser: i===1, selection:{}, created_at: ts(-20+i), updated_at: ts(-i) }));
const enFormat1 = (x) => ({ format: 1, resultat: { investissement: { investissementGlobal: x.investissementGlobal, lignes: [{ cle: "honoraires", valeur: x.honoraires }] },
  exploitation: { rentabiliteNette: x.rentabiliteNette != null ? x.rentabiliteNette / 100 : undefined }, achatRevente: { margePct: x.margePct != null ? x.margePct / 100 : undefined },
  financement: { cashflowMensuel: x.cashflowMensuel } } });
const oppVersions = OPP.filter(o=>o[5]).map(o=>({ id:"v"+o[0], opportunite_id:o[0], numero: 1, donnees: enFormat1(o[5]), validee_le: ts(-5), validee_par: o[6], preparee_par: o[6], valide_jusquau: d(25) }));
const oppInterets = OPP.flatMap(o=>Array.from({length:o[7]},(_,k)=>({ id:o[0]+"i"+k, opportunite_id:o[0], statut:["interesse","visite","offre"][k%3], created_at: ts(-k-1), client_id:"c"+(k+1) })));
const oppDemandes = OPP.flatMap(o=>Array.from({length:o[8]},(_,k)=>({ id:o[0]+"d"+k, opportunite_id:o[0], statut:"nouvelle", created_at: ts(-k) })));
export const FIXTURES = {
  invest_opportunites: opportunites, invest_opportunite_versions: oppVersions, invest_opportunite_interets: oppInterets, invest_opportunite_demandes: oppDemandes,
  invest_opportunite_supports: [], invest_opportunite_diffusions: [], invest_opportunite_evenements: [],
  sourcing_annonces: sourcingAnnonces, sourcing_criteres: sourcingCriteres, sourcing_logs: sourcingLogs,
  invest_notes: notes, invest_dossier_evenements: evenements,
  invest_clients: CRM ? [...clients, ...clientsCrm] : clients, invest_prospects: prospects, invest_prospect_actions: prospectActions, invest_biens: BIENS ? biensStock : biens,
  invest_dossiers: dossiers, invest_dossier_etapes: etapes, utilisateurs: U,
  invest_mission_actions: actions, invest_propositions: [], invest_planning: [],
  invest_action_notifications: [], invest_suivi_financier: [],
  invest_morning_routine_items: [
    { routine_date: d(0), step_key: "priorite", item_id: "0", item_label: "Boucler l'offre rue Fictive", responsable: "Matthieu", due_date: d(0), comment: "Offre envoyée avant 17 h", created_at: ts(0) },
  ],
  planning_config: [],
};
