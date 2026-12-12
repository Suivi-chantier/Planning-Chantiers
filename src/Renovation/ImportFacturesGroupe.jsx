// src/Renovation/ImportFacturesGroupe.jsx — import groupé de factures et liste
// « À attribuer » de Rapprochement factures (projet import-factures-groupe,
// tâche 1). Réservé aux administrateurs (contrôle dans RapprochementFactures).
//
// Un PDF = une facture : chaque PDF est archivé, lu (même service que la
// saisie unitaire) et rangé dans `factures_a_attribuer`. Ces factures ne
// comptent dans AUCUN chiffre tant qu'elles ne sont pas attribuées.
// Attribution une par une (tâche 2) : « Chantier » / « Frais généraux »
// ouvrent l'écran de vérification existant de RapprochementFactures, déjà
// rempli depuis la lecture stockée ; l'enregistrement passe par les fonctions
// existantes, puis la ligne est marquée attribuée (elle quitte la liste, son
// empreinte reste). « Supprimer » retire un doublon ou une erreur.
// Un AVOIR détecté (detecterAvoir) porte un badge « Avoir », son montant est
// présenté en crédit, et « Chantier » / « Frais généraux » sont désactivés :
// il se saisit par le circuit existant « Créer un avoir fournisseur », jamais
// comme une facture (qui ajouterait un coût au lieu de le retirer).
//
// Attribution rapide (tâche 3) : chaque ligne porte une proposition d'après les
// factures déjà enregistrées du même fournisseur (« Proposé : Frais généraux ·
// Carburant… » ou « Proposé : Chantier… »), jamais appliquée sans clic. Cases à
// cocher + « Tout cocher » des lignes éligibles, puis « Attribuer N factures en
// frais généraux » : récapitulatif, confirmation, enregistrement une par une
// par la fonction existante, bilan ligne par ligne. Les factures de chantier
// restent attribuées une par une (rapprochement BL vérifié à la main).
//
// Paiement bancaire (tâche 5) : pas de fenêtre enchaînée après une attribution
// groupée ; dans le bilan, chaque facture enregistrée porte « Chercher le
// paiement », qui ouvre la fenêtre « Paiement trouvé » de Scanner un document
// (PropositionPaiementScan, mêmes règles, administrateurs seulement).
//
// Règles : importFacturesGroupe.mjs. Lectures / écritures : importFacturesGroupeDonnees.js.
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";
import { FileText, Loader2, AlertTriangle, RefreshCw, UploadCloud, Eye, Inbox, Receipt, Building2, Trash2, CheckCircle2, X, Landmark } from "lucide-react";
import {
  MESSAGE_TABLE_ABSENTE, MESSAGE_ATTRIBUTION, MESSAGE_ATTRIBUTION_INDISPONIBLE,
  NATURE_ATTRIB_CHANTIER, NATURE_ATTRIB_FRAIS_GENERAUX,
  etatAffiche, montantAffiche, texteAvancement, texteBilanImport,
  lignesNonAttribuees, idsAttribuees, attributionPossible, texteResultatAttribution, texteConfirmationSuppression,
  detecterAvoir, montantAvoirAffiche, texteBlocageAvoir,
  detecterDeviseLigne, montantDeviseAffiche, badgeDevise,
  propositionAttribution, eligibiliteGroupeFg, construireAttributionGroupeeFg, bilanAttributionGroupee, texteBoutonGroupe,
  PROPOSITION_CHANTIER, PROPOSITION_FRAIS_GENERAUX, RESULTAT_ENREGISTREE,
  estDepotSousTraitant, lectureDepotAFaire, texteDepotSousTraitant,
} from "./importFacturesGroupe.js";
import { CATEGORIES_FG, libelleCategorieFg } from "./facturesFraisGeneraux.js";
import {
  lireFacturesAAttribuer, importerFactures, urlApercu,
  preparerAttribution, marquerFactureAttribuee, supprimerFactureAAttribuer,
  lireFacturesDesFournisseurs, attribuerGroupeFraisGeneraux, lireDepotSousTraitant,
} from "./importFacturesGroupeDonnees";
import PropositionPaiementScan from "./PropositionPaiementScan.jsx";

/**
 * Liste « À attribuer » relue depuis la base + import groupé + attribution.
 * `lignes` (non attribuées, affichées et comptées) vaut null tant que la
 * liste n'est pas lue (chargement, erreur, table absente) : jamais une liste
 * vide trompeuse. `toutes` garde aussi les lignes attribuées : leurs
 * empreintes empêchent de réimporter le même PDF.
 */
export function useFacturesAAttribuer({ fournisseurs = [], profil = null, actif = true } = {}) {
  const [toutes, setLignes] = useState(null);
  const [attributionDisponible, setAttributionDisponible] = useState(false);
  // Bilan de la dernière attribution ou suppression : { ton, texte } ou null.
  const [resultat, setResultat] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [absente, setAbsente] = useState(false);
  const [imp, setImp] = useState({ enCours: false, faits: 0, total: 0, bilan: null });
  // Factures déjà enregistrées des fournisseurs de la liste (proposition
  // d'attribution) : data null tant qu'elles ne sont pas lues, erreur dite.
  const [histo, setHisto] = useState({ data: null, erreur: null });

  const recharger = useCallback(async () => {
    if (!actif) return;
    setChargement(true);
    const { data, error, absente: abs, attributionDisponible: dispo } = await lireFacturesAAttribuer();
    setAbsente(!!abs);
    setAttributionDisponible(!!dispo);
    setErreur(error && !abs ? (error.message || String(error)) : "");
    setLignes(error ? null : data);
    setChargement(false);
    if (!error) {
      setHisto(h => ({ data: h.data, erreur: null }));
      const h = await lireFacturesDesFournisseurs(lignesNonAttribuees(data).map(l => l.fournisseur_id));
      setHisto(h);
    }
  }, [actif]);
  useEffect(() => { recharger(); }, [recharger]);

  const importer = useCallback(async (fichiers) => {
    const liste = Array.from(fichiers || []);
    if (!liste.length || imp.enCours || absente || toutes == null) return;
    setImp({ enCours: true, faits: 0, total: 0, bilan: null });
    const bilan = await importerFactures(liste, {
      fournisseurs,
      saisiPar: profil?.nom || profil?.email || null,
      empreintesConnues: (toutes || []).map(l => l.empreinte_sha256),
      onAvancement: ({ faits, total }) => setImp(s => ({ ...s, faits, total })),
      onLigne: (l) => setLignes(prev => [l, ...(prev || []).filter(x => x.id !== l.id)]),
    });
    setImp(s => ({ ...s, enCours: false, bilan }));
    await recharger();
  }, [imp.enCours, absente, toutes, fournisseurs, profil, recharger]);

  // Marque la ligne attribuée après l'enregistrement RÉUSSI de la facture
  // (circuit existant). Échec : dit clairement (facture enregistrée, ligne
  // encore dans la liste → risque de doublon visible).
  const marquerAttribuee = useCallback(async ({ ligne, factureId, nature }) => {
    const marquage = await marquerFactureAttribuee(ligne.id, factureId);
    setResultat(texteResultatAttribution({ nature, nomFichier: ligne.nom_fichier, marquage }));
    await recharger();
    return marquage;
  }, [recharger]);

  const supprimer = useCallback(async (ligne) => {
    if (!window.confirm(texteConfirmationSuppression(ligne))) return;
    const r = await supprimerFactureAAttribuer(ligne.id);
    setResultat(r.erreur
      ? { ton: "danger", texte: `« ${ligne.nom_fichier} » n'a pas pu être retirée de la liste : ${r.erreur}.` }
      : { ton: "success", texte: `« ${ligne.nom_fichier} » a été retirée de la liste (aucune facture enregistrée).` });
    await recharger();
  }, [recharger]);

  // Attribution groupée en frais généraux (enregistrement existant, une par une).
  const attribuerGroupe = useCallback(async (items, { onAvancement } = {}) => {
    const resultats = await attribuerGroupeFraisGeneraux(items, { saisiPar: profil?.nom || profil?.email || null, onAvancement });
    await recharger();
    return resultats;
  }, [profil, recharger]);

  // Facture déposée par un sous-traitant (tâche 13 des chantiers sous-traités) :
  // lecture à la demande, même service que l'import groupé.
  const lireDepot = useCallback(async (ligne) => {
    const r = await lireDepotSousTraitant(ligne, fournisseurs);
    setResultat(r.erreur
      ? { ton: "danger", texte: `« ${ligne.nom_fichier} » : ${r.erreur}` }
      : { ton: "success", texte: `« ${ligne.nom_fichier} » a été lue. Vérifiez-la, puis attribuez-la à son chantier.` });
    await recharger();
    return r;
  }, [fournisseurs, recharger]);

  const lignes = toutes == null ? null : lignesNonAttribuees(toutes);
  return {
    histo, attribuerGroupe, lireDepot,
    lignes, toutes, chargement, erreur, absente, recharger, importer, imp, disponible: !absente && lignes != null,
    attributionDisponible, preparerAttribution, marquerAttribuee, supprimer, resultat, setResultat,
  };
}

const dateFr = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "illisible");

// `onAttribuer({ ligne, nature, fichiers, extraction })` : ouvre l'écran de
// vérification existant (RapprochementFactures), déjà rempli.
// `onFraisGenerauxEnregistres()` : après une attribution groupée, recharge
// l'onglet Frais généraux.
export function ListeAAttribuer({ T, acc, isMobile = false, aa, fournisseurs = [], chantiersMap = {}, inputRef, onAttribuer, onFraisGenerauxEnregistres, estAdmin = false }) {
  const { lignes, toutes, chargement, erreur, absente, recharger, importer, imp, disponible, attributionDisponible, resultat, setResultat, histo } = aa;
  // Attribution rapide : propositions et éligibilité de chaque ligne.
  const propositions = useMemo(() => {
    const m = {};
    for (const l of lignes || []) m[l.id] = propositionAttribution(l, { factures: histo?.data ?? null, erreurFactures: histo?.erreur || null });
    return m;
  }, [lignes, histo]);
  const eligibilites = useMemo(() => {
    const m = {};
    for (const l of lignes || []) m[l.id] = eligibiliteGroupeFg(l, { proposition: propositions[l.id] });
    return m;
  }, [lignes, propositions]);
  const idsEligibles = (lignes || []).filter(l => eligibilites[l.id]?.eligible).map(l => l.id);
  const [coches, setCoches] = useState(() => new Set());
  const [categorieUnique, setCategorieUnique] = useState("");
  // { etape: "recap" | "enCours" | "bilan", recap, faits, total, bilan } ou null.
  const [groupe, setGroupe] = useState(null);
  // Facture du bilan pour laquelle « Chercher le paiement » a été cliqué (id) ou null.
  const [paiementBilan, setPaiementBilan] = useState(null);
  // Seules les lignes encore éligibles comptent (une ligne attribuée ou devenue inéligible sort de la sélection).
  const selection = idsEligibles.filter(id => coches.has(id));
  const toutCoche = idsEligibles.length > 0 && selection.length === idsEligibles.length;
  const basculer = (id) => setCoches(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toutCocher = () => setCoches(toutCoche ? new Set() : new Set(idsEligibles));
  const ouvrirRecap = () => {
    const choisies = (lignes || []).filter(l => selection.includes(l.id));
    setGroupe({ etape: "recap", recap: construireAttributionGroupeeFg({ lignes: choisies, propositions, categorieUnique, fournisseurs }) });
  };
  const confirmerGroupe = async () => {
    if (!groupe?.recap?.aEnregistrer?.length || groupe.etape !== "recap") return;
    const items = groupe.recap.aEnregistrer;
    setResultat(null);
    setGroupe({ etape: "enCours", faits: 0, total: items.length });
    const resultats = await aa.attribuerGroupe(items, { onAvancement: ({ faits, total }) => setGroupe(g => ({ ...g, faits, total })) });
    setCoches(new Set());
    setPaiementBilan(null);
    setGroupe({ etape: "bilan", bilan: bilanAttributionGroupee(resultats) });
    await onFraisGenerauxEnregistres?.();
  };
  const [survol, setSurvol] = useState(false);
  const [apercu, setApercu] = useState({}); // id -> { enCours, erreur }
  const [ouverture, setOuverture] = useState({}); // id -> { enCours: nature, erreur }
  const [lectureDepot, setLectureDepot] = useState({}); // id -> true pendant « Lire la facture »
  const lireDepot = async (l) => {
    if (lectureDepot[l.id] || !aa.lireDepot) return;
    setResultat(null);
    setLectureDepot(m => ({ ...m, [l.id]: true }));
    try { await aa.lireDepot(l); } finally { setLectureDepot(m => ({ ...m, [l.id]: false })); }
  };
  const attribuees = idsAttribuees(toutes);
  const localRef = useRef(null);
  const ref = inputRef || localRef;
  const nomFournisseur = (l) => fournisseurs.find(f => f.id === l.fournisseur_id)?.nom || null;

  const carte = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: "16px 18px", marginBottom: SPACING.md, boxShadow: CARD_SHADOW };
  const bouton = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 40, padding: "0 14px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
  const alerte = (sem, contenu, data) => (
    <div role="alert" {...data} style={{ ...carte, boxShadow: "none", borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg, display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Icon as={AlertTriangle} size={18} color={sem.color} style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: 1, fontSize: FONT.sm.size, color: T.text }}>{contenu}</div>
    </div>
  );

  if (absente) return alerte(SEMANTIC.warning, <><strong>{MESSAGE_TABLE_ABSENTE}</strong> Le reste de Rapprochement factures fonctionne normalement.</>, { "data-import-groupe-indisponible": true });

  const ouvrirApercu = async (l) => {
    const chemin = Array.isArray(l.fichiers) ? l.fichiers[0] : null;
    if (!chemin) { setApercu(a => ({ ...a, [l.id]: { erreur: "Aucun fichier archivé." } })); return; }
    // Fenêtre ouverte tout de suite (sinon bloquée par le navigateur), remplie avec l'URL signée.
    const fenetre = window.open("", "_blank");
    setApercu(a => ({ ...a, [l.id]: { enCours: true } }));
    const r = await urlApercu(chemin);
    if (r.url) { if (fenetre) fenetre.location.href = r.url; else window.open(r.url, "_blank"); setApercu(a => ({ ...a, [l.id]: {} })); }
    else { fenetre?.close(); setApercu(a => ({ ...a, [l.id]: { erreur: r.erreur } })); }
  };

  // Prépare la ligne (lecture stockée + PDF archivé), puis ouvre l'écran de vérification.
  const attribuer = async (l, nature) => {
    if (!attributionDisponible || !onAttribuer || ouverture[l.id]?.enCours) return;
    const av = detecterAvoir(l, l.extraction);
    if (av.avoir) { setOuverture(o => ({ ...o, [l.id]: { erreur: texteBlocageAvoir(av) } })); return; }
    setResultat(null);
    setOuverture(o => ({ ...o, [l.id]: { enCours: nature } }));
    const prep = await aa.preparerAttribution(l);
    if (prep.erreur) { setOuverture(o => ({ ...o, [l.id]: { erreur: prep.erreur } })); return; }
    // Lecture complète relue : un avoir repéré seulement là reste bloqué.
    const avComplet = detecterAvoir(l, prep.extraction);
    if (avComplet.avoir) { setOuverture(o => ({ ...o, [l.id]: { erreur: texteBlocageAvoir(avComplet) } })); return; }
    try {
      await onAttribuer({ ligne: l, nature, fichiers: prep.fichiers, extraction: prep.extraction });
      setOuverture(o => ({ ...o, [l.id]: {} }));
    } catch (e) {
      setOuverture(o => ({ ...o, [l.id]: { erreur: "Ouverture impossible : " + (e?.message || "erreur inconnue") } }));
    }
  };

  const bandeauResultat = resultat && (
    <div role={resultat.ton === "danger" ? "alert" : "status"} data-import-groupe-resultat={resultat.ton}
      style={{ ...carte, boxShadow: "none", display: "flex", gap: 10, alignItems: "flex-start", borderColor: SEMANTIC[resultat.ton].border, borderLeft: `3px solid ${SEMANTIC[resultat.ton].color}`, background: SEMANTIC[resultat.ton].bg }}>
      <Icon as={resultat.ton === "danger" ? AlertTriangle : CheckCircle2} size={18} color={SEMANTIC[resultat.ton].color} style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: 1, fontSize: FONT.sm.size, color: T.text, fontWeight: resultat.ton === "danger" ? 700 : 500 }}>{resultat.texte}</div>
      <button onClick={() => setResultat(null)} aria-label="Fermer" style={{ background: "transparent", border: "none", color: T.textSub, cursor: "pointer", padding: 2 }}><Icon as={X} size={16} /></button>
    </div>
  );

  const zoneDepot = (
    <div data-import-groupe-depot
      onDragOver={e => { e.preventDefault(); if (disponible && !imp.enCours) setSurvol(true); }}
      onDragLeave={() => setSurvol(false)}
      onDrop={e => { e.preventDefault(); setSurvol(false); if (disponible && !imp.enCours) importer(e.dataTransfer?.files); }}
      style={{ ...carte, borderStyle: "dashed", borderWidth: 2, borderColor: survol ? acc.accent : T.border, background: survol ? acc.bg10 : T.surface, textAlign: "center", padding: "22px 18px" }}>
      <input ref={ref} type="file" accept="application/pdf,.pdf" multiple hidden
        onChange={e => { importer(e.target.files); e.target.value = ""; }} />
      <Icon as={UploadCloud} size={28} color={acc.accent} />
      <div style={{ fontWeight: 800, fontSize: FONT.md.size, color: T.text, marginTop: 6 }}>Importer plusieurs factures</div>
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, margin: "4px 0 12px" }}>
        Glissez ici tous les PDF du mois, ou choisissez-les. Un PDF = une facture : chacune est archivée et lue automatiquement.
      </div>
      <button onClick={() => ref.current?.click()} disabled={!disponible || imp.enCours} style={{ ...bouton, background: acc.accent, color: acc.onAccent, border: "none", opacity: !disponible || imp.enCours ? 0.6 : 1, cursor: !disponible || imp.enCours ? "not-allowed" : "pointer" }}>
        <Icon as={FileText} size={16} /> Choisir les PDF
      </button>
    </div>
  );

  const pct = imp.total ? Math.round((imp.faits / imp.total) * 100) : 0;
  const avancement = (imp.enCours || imp.bilan) && (
    <div data-import-groupe-avancement style={carte}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: T.text, fontSize: FONT.sm.size }}>
        {imp.enCours && <Icon as={Loader2} size={16} className="spin" />}
        {imp.enCours ? (imp.total ? texteAvancement(imp) : "Préparation des fichiers…") : "Import terminé"}
      </div>
      {imp.total > 0 && (
        <div style={{ marginTop: 8, height: 8, borderRadius: 4, background: T.bg, overflow: "hidden" }} role="progressbar" aria-valuemin={0} aria-valuemax={imp.total} aria-valuenow={imp.faits}>
          <div style={{ width: `${pct}%`, height: "100%", background: acc.accent, transition: "width .2s" }} />
        </div>
      )}
      {imp.bilan && (
        <div style={{ marginTop: 8, fontSize: FONT.sm.size, color: T.textSub }}>
          <div>{texteBilanImport({ lues: imp.bilan.lues, illisibles: imp.bilan.illisibles, doublonsFichier: imp.bilan.doublonsFichier.length, erreurs: imp.bilan.erreurs.length, refuses: imp.bilan.refuses.length })}.</div>
          {imp.bilan.doublonsFichier.length > 0 && <div style={{ marginTop: 4 }}>Déjà importés, non renvoyés : {imp.bilan.doublonsFichier.join(", ")}.</div>}
          {imp.bilan.refuses.length > 0 && <div style={{ marginTop: 4 }}>Pas des PDF, ignorés : {imp.bilan.refuses.join(", ")}.</div>}
          {imp.bilan.erreurs.map((e, i) => <div key={i} style={{ marginTop: 4, color: SEMANTIC.danger.color }}>{e.nom} : {e.erreur}</div>)}
        </div>
      )}
    </div>
  );

  // Barre de sélection : « Tout cocher », catégorie unique, bouton groupé.
  const barreSelection = attributionDisponible && lignes && lignes.length > 0 && (
    <div data-import-groupe-selection style={{ ...carte, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ display: "inline-flex", gap: 8, alignItems: "center", fontWeight: 700, fontSize: FONT.sm.size, color: T.text, cursor: idsEligibles.length ? "pointer" : "not-allowed" }}>
          <input type="checkbox" data-import-groupe-tout-cocher checked={toutCoche} disabled={!idsEligibles.length || groupe?.etape === "enCours"} onChange={toutCocher} style={{ width: 18, height: 18 }} />
          Tout cocher ({idsEligibles.length} facture{idsEligibles.length > 1 ? "s" : ""} sélectionnable{idsEligibles.length > 1 ? "s" : ""})
        </label>
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: FONT.sm.size, color: T.textSub }}>
          Catégorie :
          <select data-import-groupe-categorie-unique value={categorieUnique} onChange={e => setCategorieUnique(e.target.value)} disabled={groupe?.etape === "enCours"}
            style={{ minHeight: 36, borderRadius: 10, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, padding: "0 8px" }}>
            <option value="">catégorie proposée de chaque facture</option>
            {CATEGORIES_FG.map(c => <option key={c.id} value={c.id}>{c.libelle} (pour toutes)</option>)}
          </select>
        </label>
        <button data-import-groupe-attribuer-groupe onClick={ouvrirRecap} disabled={!selection.length || !!groupe}
          style={{ ...bouton, background: selection.length && !groupe ? acc.accent : T.surface, color: selection.length && !groupe ? acc.onAccent : T.textSub, border: selection.length && !groupe ? "none" : bouton.border, opacity: selection.length && !groupe ? 1 : 0.6, cursor: selection.length && !groupe ? "pointer" : "not-allowed" }}>
          <Icon as={Building2} size={15} /> {texteBoutonGroupe(selection.length)}
        </button>
      </div>
      <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>
        L'attribution groupée ne concerne que les factures proposées en frais généraux. Les factures de chantier et la première facture d'un nouveau fournisseur s'attribuent une par une. Rien n'est enregistré sans confirmation.
      </div>
      {histo?.erreur && <div role="alert" style={{ fontSize: FONT.xs.size, color: SEMANTIC.danger.color }}>Propositions impossibles : les factures précédentes des fournisseurs n'ont pas pu être lues ({histo.erreur}).</div>}
    </div>
  );

  const cellule = { padding: "6px 8px", borderBottom: `1px solid ${T.border}`, textAlign: "left", fontSize: FONT.sm.size, color: T.text };
  const panneauGroupe = groupe && (
    <div data-import-groupe-panneau={groupe.etape} role={groupe.etape === "recap" ? "dialog" : "status"} style={{ ...carte, borderColor: acc.accent, borderWidth: 2 }}>
      {groupe.etape === "recap" && (<>
        <div style={{ fontWeight: 800, fontSize: FONT.md.size, color: T.text, marginBottom: 6 }}>
          {groupe.recap.aEnregistrer.length
            ? `Enregistrer ${groupe.recap.aEnregistrer.length} facture${groupe.recap.aEnregistrer.length > 1 ? "s" : ""} en frais généraux ?`
            : "Aucune facture à enregistrer"}
        </div>
        {groupe.recap.aEnregistrer.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table data-import-groupe-recap style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{["Fournisseur", "N°", "Date", "HT", "Catégorie"].map(h => <th key={h} style={{ ...cellule, color: T.textSub, fontWeight: 700 }}>{h}</th>)}</tr></thead>
              <tbody>
                {groupe.recap.aEnregistrer.map(({ ligne, facture, categorie }) => (
                  <tr key={ligne.id}>
                    <td style={cellule}>{facture.fournisseur_nom || "—"}</td>
                    <td style={cellule}>{facture.numero}</td>
                    <td style={cellule}>{dateFr(facture.date_facture)}</td>
                    <td style={{ ...cellule, whiteSpace: "nowrap" }}>{montantAffiche(facture.montant_ht)}</td>
                    <td style={cellule}>{libelleCategorieFg(categorie)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {groupe.recap.exclues.length > 0 && (
          <div data-import-groupe-exclues style={{ marginTop: 8, fontSize: FONT.sm.size, color: T.textSub }}>
            <div style={{ fontWeight: 700 }}>Non incluses :</div>
            {groupe.recap.exclues.map(({ ligne, raison }) => <div key={ligne.id}>{ligne.nom_fichier} : {raison}</div>)}
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: FONT.xs.size, color: T.textSub }}>
          Chaque facture est enregistrée comme dans l'onglet Frais généraux (statut « enregistrée », à valider ensuite), avec les mêmes contrôles et le même refus des doublons. Une facture refusée n'empêche pas les autres.
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <button data-import-groupe-confirmer onClick={confirmerGroupe} disabled={!groupe.recap.aEnregistrer.length}
            style={{ ...bouton, background: acc.accent, color: acc.onAccent, border: "none", opacity: groupe.recap.aEnregistrer.length ? 1 : 0.6, cursor: groupe.recap.aEnregistrer.length ? "pointer" : "not-allowed" }}>
            <Icon as={CheckCircle2} size={15} /> Confirmer l'enregistrement
          </button>
          <button onClick={() => setGroupe(null)} style={bouton}>Annuler</button>
        </div>
      </>)}
      {groupe.etape === "enCours" && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: T.text, fontSize: FONT.sm.size }}>
          <Icon as={Loader2} size={16} className="spin" /> Enregistrement en frais généraux : {groupe.faits ?? 0} / {groupe.total ?? 0}
        </div>
      )}
      {groupe.etape === "bilan" && (<>
        <div style={{ fontWeight: 800, color: SEMANTIC[groupe.bilan.ton].color, fontSize: FONT.sm.size }}>{groupe.bilan.texte}.</div>
        <div data-import-groupe-bilan style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 2 }}>
          {groupe.bilan.lignes.map((b, i) => (
            <div key={i}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 200, fontSize: FONT.sm.size, color: b.statut === RESULTAT_ENREGISTREE ? T.text : SEMANTIC.danger.color }}>
                  {b.nom}{b.numero ? ` (n° ${b.numero})` : ""} : {b.texte}
                </div>
                {estAdmin && b.factureId && paiementBilan !== b.factureId && (
                  <button data-import-groupe-chercher-paiement={b.factureId} onClick={() => setPaiementBilan(b.factureId)} style={{ ...bouton, minHeight: 32, padding: "0 10px", fontSize: 12.5 }}>
                    <Icon as={Landmark} size={14} /> Chercher le paiement
                  </button>
                )}
              </div>
              {estAdmin && b.factureId && paiementBilan === b.factureId && (
                <PropositionPaiementScan T={T} acc={acc} estAdmin={estAdmin} piece={{ type: "facture", id: b.factureId }} />
              )}
            </div>
          ))}
        </div>
        <button onClick={() => { setPaiementBilan(null); setGroupe(null); }} style={{ ...bouton, marginTop: 8 }}>Fermer</button>
      </>)}
    </div>
  );

  let contenu;
  if (chargement && lignes == null) {
    contenu = <div style={{ ...carte, textAlign: "center", color: T.textSub }}><Icon as={Loader2} size={18} className="spin" /> Chargement de la liste « À attribuer »…</div>;
  } else if (erreur && lignes == null) {
    contenu = alerte(SEMANTIC.danger, <>
      <div style={{ fontWeight: 800, marginBottom: 4 }}>La liste « À attribuer » n'a pas pu être lue.</div>
      <div style={{ marginBottom: 8 }}>Ce n'est pas une liste vide : la lecture a échoué ({erreur}).</div>
      <button onClick={recharger} style={bouton}><Icon as={RefreshCw} size={15} /> Réessayer</button>
    </>);
  } else if (lignes && lignes.length === 0) {
    contenu = <div style={{ ...carte, textAlign: "center", color: T.textSub }}><Icon as={Inbox} size={22} style={{ opacity: 0.55 }} /><div style={{ marginTop: 6 }}>Aucune facture en attente d'attribution.</div></div>;
  } else if (lignes) {
    contenu = (
      <div data-import-groupe-liste style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {lignes.map(l => {
          const e = etatAffiche(l, { attribuees });
          const ou = ouverture[l.id] || {};
          const av = detecterAvoir(l, l.extraction);
          // Devise étrangère (tâche 6) : montant jamais présenté en euros, jamais converti.
          const dev = detecterDeviseLigne(l, l.extraction);
          const peutAttribuer = attributionDisponible && attributionPossible(l, l.extraction) && !!onAttribuer && !ou.enCours;
          const sem = av.avoir ? SEMANTIC.danger : (SEMANTIC[e.ton] || SEMANTIC.info);
          const nom = nomFournisseur(l);
          const ap = apercu[l.id] || {};
          const prop = propositions[l.id];
          const elig = eligibilites[l.id] || { eligible: false, raison: null };
          const propose = (nat) => !!prop && prop.type === nat;
          return (
            <div key={l.id} data-import-groupe-ligne={e.cle} data-import-groupe-avoir={av.avoir ? "oui" : undefined} data-import-groupe-devise={dev.etrangere ? dev.devise : undefined} style={{ ...carte, marginBottom: 0, padding: "12px 14px", borderLeft: `3px solid ${sem.color}`, display: "flex", gap: 12, alignItems: isMobile ? "flex-start" : "center", flexDirection: isMobile ? "column" : "row" }}>
              {attributionDisponible && (
                <input type="checkbox" data-import-groupe-coche={l.id}
                  checked={elig.eligible && coches.has(l.id)} disabled={!elig.eligible || groupe?.etape === "enCours"}
                  onChange={() => basculer(l.id)}
                  aria-label={elig.eligible ? `Cocher pour l'attribution groupée en frais généraux` : `Non sélectionnable : ${elig.raison}`}
                  title={elig.eligible ? "Cocher pour l'attribution groupée en frais généraux" : `Non sélectionnable : ${elig.raison}`}
                  style={{ width: 18, height: 18, flexShrink: 0, cursor: elig.eligible ? "pointer" : "not-allowed" }} />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, color: T.text, fontSize: FONT.base.size }}>
                  {nom || (l.fournisseur_nom_lu ? `${l.fournisseur_nom_lu} (fournisseur non reconnu)` : l.etat_lecture === "illisible" ? "Fournisseur illisible" : "Fournisseur non lu")}
                </div>
                <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>
                  N° {l.numero || "illisible"} · {dateFr(l.date_facture)} · {av.avoir
                    ? <strong style={{ color: SEMANTIC.danger.color }}>{montantAvoirAffiche(l.montant_ht)}</strong>
                    : dev.etrangere
                      ? <strong data-import-groupe-montant-devise style={{ color: SEMANTIC.warning.color }}>{montantDeviseAffiche(l.montant_ht, dev)} HT</strong>
                      : `${montantAffiche(l.montant_ht)} HT`}
                </div>
                <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom_fichier}</div>
                {estDepotSousTraitant(l) && (
                  <div data-import-groupe-depot-sous-traitant style={{ fontSize: FONT.xs.size, marginTop: 4, fontWeight: 700, color: T.text }}>
                    {texteDepotSousTraitant(l, chantiersMap?.[l.chantier_propose_id]?.nom || null)}
                  </div>
                )}
                {attributionDisponible && prop && (
                  <div data-import-groupe-proposition={prop.type || "aucune"} style={{ fontSize: FONT.xs.size, marginTop: 4, fontWeight: prop.type ? 700 : 500, color: prop.type ? acc.accent : T.textSub }}>
                    {prop.texte}
                  </div>
                )}
                {attributionDisponible && !elig.eligible && elig.raison && prop?.type !== PROPOSITION_CHANTIER && (
                  <div data-import-groupe-non-selectionnable style={{ fontSize: FONT.xs.size, marginTop: 2, color: T.textSub }}>Attribution groupée : {elig.raison}</div>
                )}
              </div>
              {dev.etrangere && <span data-import-groupe-badge-devise title={`Facture en ${dev.libelle} : ${dev.raison}. Montant à saisir en euros à l'attribution (aucune conversion automatique).`} style={{ fontSize: FONT.sm.size, fontWeight: 800, padding: "4px 10px", borderRadius: RADIUS.pill, color: "#fff", background: SEMANTIC.warning.color, letterSpacing: 0.4, whiteSpace: "nowrap" }}>{badgeDevise(dev)}</span>}
              {av.avoir && <span data-import-groupe-badge-avoir title={`Avoir détecté : ${av.motif}`} style={{ fontSize: FONT.sm.size, fontWeight: 800, padding: "4px 10px", borderRadius: RADIUS.pill, color: "#fff", background: SEMANTIC.danger.color, textTransform: "uppercase", letterSpacing: 0.4 }}>Avoir</span>}
              <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: (SEMANTIC[e.ton] || SEMANTIC.info).color, background: (SEMANTIC[e.ton] || SEMANTIC.info).bg, border: `1px solid ${(SEMANTIC[e.ton] || SEMANTIC.info).border}`, maxWidth: isMobile ? "100%" : 320 }}>{e.libelle}</span>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                <button onClick={() => ouvrirApercu(l)} disabled={ap.enCours} style={bouton}>
                  <Icon as={ap.enCours ? Loader2 : Eye} size={15} className={ap.enCours ? "spin" : undefined} /> Aperçu
                </button>
                {ap.erreur && <span style={{ fontSize: FONT.xs.size, color: SEMANTIC.danger.color }}>{ap.erreur}</span>}
              </div>
              <div data-import-groupe-actions style={{ display: "flex", flexDirection: "column", alignItems: isMobile ? "stretch" : "flex-end", gap: 4, width: isMobile ? "100%" : undefined }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: isMobile ? "stretch" : "flex-end" }}>
                  {lectureDepotAFaire(l) && (
                    <button data-import-groupe-lire-depot onClick={() => lireDepot(l)} disabled={!!lectureDepot[l.id]}
                      title="Facture déposée par le sous-traitant : la lire (même lecture que l'import groupé) avant de l'attribuer"
                      style={{ ...bouton, background: acc.accent, color: acc.onAccent, border: "none", flex: isMobile ? 1 : undefined, opacity: lectureDepot[l.id] ? 0.6 : 1 }}>
                      <Icon as={lectureDepot[l.id] ? Loader2 : FileText} size={15} className={lectureDepot[l.id] ? "spin" : undefined} /> {lectureDepot[l.id] ? "Lecture…" : "Lire la facture"}
                    </button>
                  )}
                  <button data-import-groupe-attribuer="chantier" onClick={() => attribuer(l, NATURE_ATTRIB_CHANTIER)} disabled={!peutAttribuer}
                    title={av.avoir ? "Avoir : il ne peut pas être enregistré comme facture" : "Facture de chantier : écran de vérification déjà rempli, rapprochement avec ses BL"}
                    style={{ ...bouton, flex: isMobile ? 1 : undefined, opacity: peutAttribuer ? 1 : 0.55, cursor: peutAttribuer ? "pointer" : "not-allowed", ...(propose(PROPOSITION_CHANTIER) ? { borderColor: acc.accent, borderWidth: 2 } : {}) }}>
                    <Icon as={ou.enCours === NATURE_ATTRIB_CHANTIER ? Loader2 : Receipt} size={15} className={ou.enCours === NATURE_ATTRIB_CHANTIER ? "spin" : undefined} /> Chantier
                  </button>
                  <button data-import-groupe-attribuer="frais_generaux" onClick={() => attribuer(l, NATURE_ATTRIB_FRAIS_GENERAUX)} disabled={!peutAttribuer}
                    title={av.avoir ? "Avoir : il ne peut pas être enregistré comme facture" : "Frais généraux : catégorie à choisir, ni BL ni chantier"}
                    style={{ ...bouton, flex: isMobile ? 1 : undefined, opacity: peutAttribuer ? 1 : 0.55, cursor: peutAttribuer ? "pointer" : "not-allowed", ...(propose(PROPOSITION_FRAIS_GENERAUX) ? { borderColor: acc.accent, borderWidth: 2 } : {}) }}>
                    <Icon as={ou.enCours === NATURE_ATTRIB_FRAIS_GENERAUX ? Loader2 : Building2} size={15} className={ou.enCours === NATURE_ATTRIB_FRAIS_GENERAUX ? "spin" : undefined} /> Frais généraux
                  </button>
                  <button data-import-groupe-supprimer onClick={() => aa.supprimer(l)} disabled={!!ou.enCours} aria-label="Supprimer de la liste"
                    title="Retirer de la liste (doublon, fichier déposé par erreur)"
                    style={{ ...bouton, color: SEMANTIC.danger.color, borderColor: SEMANTIC.danger.border }}>
                    <Icon as={Trash2} size={15} /> Supprimer
                  </button>
                </div>
                {av.avoir && !ou.erreur && <span data-import-groupe-blocage-avoir style={{ fontSize: FONT.xs.size, color: SEMANTIC.danger.color, fontWeight: 700, maxWidth: 360 }}>{texteBlocageAvoir(av)}</span>}
                {ou.erreur && <span role="alert" style={{ fontSize: FONT.xs.size, color: SEMANTIC.danger.color, maxWidth: 360 }}>{ou.erreur}</span>}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div data-import-groupe>
      {zoneDepot}
      {avancement}
      {bandeauResultat}
      {lignes && !attributionDisponible
        ? alerte(SEMANTIC.warning, MESSAGE_ATTRIBUTION_INDISPONIBLE, { "data-import-groupe-attribution-indisponible": true })
        : <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.sm }}>{MESSAGE_ATTRIBUTION}</div>}
      {panneauGroupe}
      {barreSelection}
      {contenu}
    </div>
  );
}
