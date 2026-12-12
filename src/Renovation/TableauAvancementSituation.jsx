// ─────────────────────────────────────────────────────────────────────────────
// TableauAvancementSituation — États financiers → onglet « Avancement de
// chantier » : le tableau d'avancement des situations, calculé par
// l'application, en LECTURE SEULE (projet « Tableau d'avancement des
// situations », tâche 1b ; docs/projets/tableau-avancement-situations.md).
//
// Aucun calcul ici :
//   - lectures : situationAvancementLecture.js ;
//   - chantiers et devis du tableau, rattachement devis → chantier :
//     situationAvancementDonnees.mjs ;
//   - colonnes A à R, sous-totaux, TOTAL, total à provisionner :
//     situationAvancement.mjs.
// L'écran met en forme (formats fr-FR) et montre la source de chaque case au
// survol. Une case inconnue affiche son motif, jamais 0.
//
// Tâche 3b : « Valider la situation » (figée, elle ne bouge plus et
// s'affiche depuis ses valeurs enregistrées), « Créer une version corrigée »,
// sélecteur de version ; colonne D = dernière version validée de la situation
// précédente (validationSituation.mjs). Écritures :
// situationAvancementEcriture.js. Pas encore (tâche 5) : base recalée
// (Briollay : « base intervenante à reprendre »).
//
// Tâche 3c, sur un BROUILLON seulement (une situation validée ne se modifie
// jamais : version corrigée) : clic sur une case → valeur forcée avec motif
// (case violette « forcée », motif au survol) ; lignes saisies à la main
// (badge « saisie manuelle ») ; chantiers en litige (bloc « Litiges /
// protocole en cours », hors total à provisionner) ; liste « Chantiers
// finis ». Le tableau affiché = calcul (situationAvancement.mjs) complété par
// completerSituation (situationAvancementSaisies.mjs) ; écritures :
// situationAvancementSaisiesEcriture.js.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { RADIUS } from "../constants";
import { Icon } from "../ui";
import { Clock, Euro, TrendingUp, Calculator, Info, FileSpreadsheet, Lock, CheckCircle2, GitBranch } from "lucide-react";
import { calculerSituationAvancement, etatChantierALaDate, ETAT_VALEUR } from "./situationAvancement.js";
import { controlerSituation, dateDebutPeriode } from "./controlesSituation.js";
import BandeauControlesSituation from "./BandeauControlesSituation.jsx";
import { preparerSituation, datesSituation, dateSituationParDefaut, dateSituationFr, basesPourCalcul } from "./situationAvancementDonnees.js";
import { entreesFinanceChantier } from "./financeOperations.js";
import { chargerDonneesSituation } from "./situationAvancementLecture.js";
import {
  versionsDeLaDate, versionParDefaut, etatVersion, peutCorriger, choisirSituationPrecedente, situationPrecedentePourCalcul,
  reconstruireSituation, mentionValidation, STATUT_SITUATION,
} from "./validationSituation.js";
import { chargerVersionsSituations, chargerSituationFigee, validerSituation } from "./situationAvancementEcriture.js";
import { completerSituation, chantiersFinisPourExport, COLONNES_FORCABLES, lignesManuellesAReprendre } from "./situationAvancementSaisies.js";
import {
  chargerSaisiesSituation, chargerLitiges, forcerCase, retirerForcage, ajouterLigneManuelle, modifierLigneManuelle, supprimerLigneManuelle,
  reprendreLignesManuelles, creerVersionCorrigeeAvecSaisies, marquerLitige, leverLitige,
} from "./situationAvancementSaisiesEcriture.js";
import { ModaleForcage, PanneauLignesManuelles, PanneauLitiges, ListeChantiersFinis, VIOLET_FORCEE } from "./SaisiesSituation.jsx";

// Export Excel (tâche 4b). Un brouillon porte la mention PROVISOIRE ; une
// situation validée (tâche 3b) n'est plus provisoire. Feuille « CHANTIERS
// FINIS » : la liste de la situation (tâche 3c), figée avec elle.

/** Télécharge la situation en Excel. exceljs est lourd : façade chargée au clic seulement. */
async function telechargerSituationExcel(situation, provisoire) {
  const { exporterSituationExcel } = await import("./exportSituationExcel.js");
  const { chantiersFinis, motifChantiersFinis } = chantiersFinisPourExport(situation);
  const { buffer, nomFichier } = await exporterSituationExcel({ situation, chantiersFinis, motifChantiersFinis, provisoire: provisoire !== false });
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomFichier;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return nomFichier;
}

const SAISIES_VIDES = Object.freeze({ forcages: [], lignesManuelles: [] });

// Date du jour à Paris (AAAA-MM-JJ) : seule horloge de l'écran.
const aujourdhuiParis = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const FORMAT_COLONNE = {
  A: "texte", B: "texte", C: "eur", D: "pct", E: "pct", F: "eur", G: "pct", H: "pct", I: "eur", J: "pct",
  K: "h", L: "h", M: "h", N: "ratio", O: "pct", P: "pct", Q: "eur", R: "pct",
};
const fmtEur = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const fmtPct = (f) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(f * 100)} %`;
const fmtH = (h) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(h)} h`;
const fmtRatio = (r) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(r);
function formater(col, v) {
  switch (FORMAT_COLONNE[col]) {
    case "eur": return fmtEur(v);
    case "pct": return fmtPct(v);
    case "h": return fmtH(v);
    case "ratio": return fmtRatio(v);
    default: return String(v);
  }
}

/** Une case : valeur formatée, ou motif lisible ; source au survol. */
// Tâche 3c : case forcée (violette, motif au survol), badge « saisie
// manuelle », clic pour forcer une case d'un brouillon.
const Badge = ({ texte, couleur }) => <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 800, letterSpacing: 0.4, textTransform: "uppercase", color: couleur, border: `1px solid ${couleur}`, borderRadius: 6, padding: "0 4px", fontStyle: "normal", whiteSpace: "nowrap" }}>{texte}</span>;

function Case({ T, col, v, fort = false, forcee = null, onClick = null, badge = null }) {
  const num = FORMAT_COLONNE[col] !== "texte";
  const base = { padding: "6px 8px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, textAlign: num ? "right" : "left", verticalAlign: "top", whiteSpace: col === "B" ? "normal" : "nowrap", minWidth: col === "B" ? 220 : undefined,
    ...(forcee ? { background: `${VIOLET_FORCEE}1f`, boxShadow: `inset 0 0 0 1px ${VIOLET_FORCEE}66` } : {}), ...(onClick ? { cursor: "pointer" } : {}) };
  const clic = onClick ? { onClick } : {};
  const prefixe = forcee ? `Valeur forcée — motif : ${forcee.motif}. ` : "";
  const suffixe = onClick ? (forcee ? " (Cliquer pour modifier ou retirer le forçage.)" : " (Cliquer pour forcer la valeur.)") : "";
  if (!v) return <td style={base} {...clic} />;
  if (v.etat === ETAT_VALEUR.CONNUE || v.etat === ETAT_VALEUR.PARTIELLE) {
    const partielle = v.etat === ETAT_VALEUR.PARTIELLE;
    const negatif = typeof v.valeur === "number" && v.valeur < 0;
    return (
      <td style={{ ...base, fontWeight: fort || forcee ? 800 : 500, color: forcee ? VIOLET_FORCEE : negatif ? "#e5484d" : T.text, cursor: onClick ? "pointer" : "help" }} {...clic}
        title={`${prefixe}${partielle ? `${v.motif}. ${v.source || ""}` : v.source || ""}${suffixe}`}>
        {formater(col, v.valeur)}
        {partielle && <span style={{ marginLeft: 4, fontSize: 10, fontWeight: 800, color: "#f5a623" }}>partiel</span>}
        {forcee && <Badge texte="forcée" couleur={VIOLET_FORCEE} />}
        {badge && <Badge texte={badge} couleur="#0e7490" />}
      </td>
    );
  }
  // Inconnue ou sans objet : le motif, jamais 0.
  const sansObjet = v.etat === ETAT_VALEUR.NON_APPLICABLE;
  const texte = sansObjet && (col === "G" || col === "J") ? "—" : sansObjet && v.code === "heures_sur_ligne_principale" ? "Pas de détail" : v.motif || "inconnu";
  return (
    <td style={{ ...base, fontStyle: "italic", fontSize: 11.5, color: sansObjet ? T.textMuted : "#f5a623", cursor: onClick ? "pointer" : "help", whiteSpace: "normal", minWidth: num ? 90 : base.minWidth }} title={`${v.source || v.motif || ""}${suffixe}`} {...clic}>
      {texte}
      {badge && <Badge texte={badge} couleur="#0e7490" />}
    </td>
  );
}

function Carte({ T, icon, couleur, libelle, v, col = "C", detail }) {
  const connu = v && (v.etat === ETAT_VALEUR.CONNUE || v.etat === ETAT_VALEUR.PARTIELLE);
  return (
    <div title={v?.source || detail || ""} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8, boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: couleur + "1a", display: "flex", alignItems: "center", justifyContent: "center", color: couleur }}>
          <Icon as={icon} size={15} />
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: T.textSub }}>{libelle}</div>
      </div>
      {typeof v === "number" ? (
        <div style={{ fontSize: 22, fontWeight: 800, color: T.text }}>{v}</div>
      ) : connu ? (
        <div style={{ fontSize: 22, fontWeight: 800, color: T.text }}>
          {formater(col, v.valeur)}
          {v.etat === ETAT_VALEUR.PARTIELLE && <span style={{ marginLeft: 6, fontSize: 11, color: "#f5a623" }}>partiel</span>}
        </div>
      ) : (
        <div style={{ fontSize: 13, fontWeight: 700, fontStyle: "italic", color: "#f5a623" }}>{v?.motif || "inconnu"}</div>
      )}
      {detail && <div style={{ fontSize: 11.5, color: T.textSub }}>{detail}</div>}
    </div>
  );
}

function ListeDevis({ T, titre, aide, lignes, colonneChantier = false, id }) {
  if (!lignes.length) return null;
  return (
    <details id={id} style={{ marginTop: 12, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 14px" }}>
      <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 800, color: T.text }}>{titre} ({lignes.length})</summary>
      <div style={{ fontSize: 12, color: T.textSub, margin: "8px 0" }}>{aide}</div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>{["Affaire", "Devis", "Libellé", "Montant HT", "Signé le", colonneChantier ? "Chantier de l'appli" : "Pourquoi"].map((h) => (
              <th key={h} style={{ textAlign: h === "Montant HT" ? "right" : "left", padding: "6px 8px", fontSize: 10.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: T.textSub, borderBottom: `1px solid ${T.border}` }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {lignes.map((d) => (
              <tr key={d.id} title={d.motif}>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}` }}>{d.affaire ? `#${d.affaire}` : "—"}{d.affaireLibelle ? ` · ${d.affaireLibelle}` : ""}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" }}>{d.code}{d.nature === "avenant" ? " (avenant)" : ""}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}` }}>{d.libelle || "—"}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>{d.montant_ht != null ? fmtEur(d.montant_ht) : "montant absent"}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" }}>{d.signeLe ? dateSituationFr(d.signeLe) : "date absente"}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}` }}>{colonneChantier ? `${d.chantierNom} — ${d.raison}` : d.motif}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const bouton = (T, actif, couleur) => ({
  display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: RADIUS.md, border: `1px solid ${couleur}`,
  background: actif ? couleur : T.bg, color: actif ? "#fff" : T.textSub, fontFamily: "inherit", fontSize: 13, fontWeight: 800, cursor: actif ? "pointer" : "default",
});

export default function TableauAvancementSituation({ T, acc }) {
  const aujourdhui = useMemo(() => aujourdhuiParis(), []);
  const dates = useMemo(() => datesSituation(aujourdhui, 24), [aujourdhui]);
  const [date, setDate] = useState(() => dateSituationParDefaut(aujourdhui));
  const [donnees, setDonnees] = useState(null);
  const [erreurLecture, setErreurLecture] = useState(null);
  const [exportEtat, setExportEtat] = useState({ enCours: false, erreur: null, fichier: null });
  // Situations enregistrées (tâche 3b)
  const [versions, setVersions] = useState(null);
  const [erreurVersions, setErreurVersions] = useState(null);
  const [rechargement, setRechargement] = useState(0);
  const [choixVersion, setChoixVersion] = useState(null); // { date, id }
  const [figees, setFigees] = useState({}); // id de version validée → { lignes, valeurs } | { erreur }
  const [action, setAction] = useState({ enCours: null, erreur: null, message: null });
  // Tâche 3c : saisies du brouillon (valeurs forcées, lignes manuelles), litiges.
  const [saisies, setSaisies] = useState({}); // id du brouillon → { forcages, lignesManuelles } | { erreur }
  const [rechargementSaisies, setRechargementSaisies] = useState(0);
  const [litiges, setLitiges] = useState(null);
  const [erreurLitiges, setErreurLitiges] = useState(null);
  const [rechargementLitiges, setRechargementLitiges] = useState(0);
  const [cibleForcage, setCibleForcage] = useState(null);
  const [editionManuelle, setEditionManuelle] = useState(null);

  useEffect(() => {
    let actif = true;
    chargerDonneesSituation()
      .then((d) => { if (actif) setDonnees(d); })
      .catch((e) => { if (actif) setErreurLecture(e?.message || String(e)); });
    return () => { actif = false; };
  }, []);

  useEffect(() => {
    if (!rechargementLitiges) return undefined; // premier chargement : avec les données (chargerDonneesSituation)
    let actif = true;
    chargerLitiges()
      .then((l) => { if (actif) { setLitiges(l); setErreurLitiges(null); } })
      .catch((e) => { if (actif) setErreurLitiges(e?.message || String(e)); });
    return () => { actif = false; };
  }, [rechargementLitiges]);
  const litigesLus = litiges ?? donnees?.litiges ?? [];

  useEffect(() => {
    let actif = true;
    chargerVersionsSituations()
      .then((v) => { if (actif) { setVersions(v); setErreurVersions(null); } })
      .catch((e) => { if (actif) setErreurVersions(e?.message || String(e)); });
    return () => { actif = false; };
  }, [rechargement]);

  // Version affichée : celle choisie dans le sélecteur, sinon la plus récente de la date.
  const versionsDate = useMemo(() => (versions ? versionsDeLaDate(versions, date) : []), [versions, date]);
  const versionAffichee = useMemo(() => {
    if (!versions) return null;
    const choisie = choixVersion?.date === date ? versionsDate.find((v) => String(v.id) === String(choixVersion.id)) : null;
    return choisie || versionParDefaut(versions, date);
  }, [versions, versionsDate, choixVersion, date]);
  const figee = versionAffichee?.statut === STATUT_SITUATION.VALIDEE;
  const etatAffichee = versionAffichee ? etatVersion(versionAffichee, versions) : null;
  // Colonne D : dernière version validée de la situation précédente.
  const precedente = useMemo(() => (versions ? choisirSituationPrecedente(versions, date) : null), [versions, date]);

  // Valeurs figées à lire : la version validée affichée, et celle qui sert de colonne D.
  const aLire = [figee ? versionAffichee.id : null, !figee ? precedente?.version?.id : null].filter(Boolean).map(String);
  useEffect(() => {
    aLire.filter((id) => !figees[id]).forEach((id) => {
      chargerSituationFigee(id)
        .then((r) => setFigees((f) => ({ ...f, [id]: r })))
        .catch((e) => setFigees((f) => ({ ...f, [id]: { erreur: e?.message || String(e) } })));
    });
  }, [aLire.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // État de la colonne D d'un brouillon : aucune | chargement | prete | erreur.
  const precedenteLue = precedente?.version ? figees[String(precedente.version.id)] : null;
  const etatPrecedente = erreurVersions ? "erreur" : !versions ? "chargement" : !precedente?.version ? "aucune"
    : !precedenteLue ? "chargement" : precedenteLue.erreur ? "erreur" : "prete";
  const situationPrecedente = useMemo(() => (etatPrecedente === "prete"
    ? situationPrecedentePourCalcul(precedente.version, precedenteLue.lignes, precedenteLue.valeurs) : null),
  [etatPrecedente, precedente, precedenteLue]);

  // Brouillon affiché (ou aucun : il sera créé à la première saisie) et ses saisies.
  const brouillonAffiche = !figee && versionAffichee?.statut === STATUT_SITUATION.BROUILLON ? versionAffichee : null;
  useEffect(() => {
    if (!brouillonAffiche) return undefined;
    let actif = true;
    chargerSaisiesSituation(brouillonAffiche.id)
      .then((r) => { if (actif) setSaisies((x) => ({ ...x, [brouillonAffiche.id]: r })); })
      .catch((e) => { if (actif) setSaisies((x) => ({ ...x, [brouillonAffiche.id]: { erreur: e?.message || String(e) } })); });
    return () => { actif = false; };
  }, [brouillonAffiche?.id, rechargementSaisies]); // eslint-disable-line react-hooks/exhaustive-deps
  const saisiesLues = brouillonAffiche ? saisies[String(brouillonAffiche.id)] || null : SAISIES_VIDES;
  const etatSaisies = !saisiesLues ? "chargement" : saisiesLues.erreur ? "erreur" : "prete";

  const preparation = useMemo(() => (donnees && date && etatPrecedente !== "chargement" ? preparerSituation({
    devis: donnees.devis, chantiers: donnees.chantiers, operations: donnees.operations, factures: donnees.factures, dateSituation: date,
    litiges: litigesLus, journalStatut: donnees.journalStatut || [], debutPeriode: dateDebutPeriode(date, situationPrecedente),
  }) : null), [donnees, date, litigesLus, etatPrecedente, situationPrecedente]);

  // Brouillon : recalculé à chaque ouverture.
  const situation = useMemo(() => {
    if (figee || !donnees || !preparation || etatPrecedente === "chargement" || etatSaisies !== "prete") return null;
    const chParId = new Map(donnees.chantiers.map((c) => [String(c.id), c]));
    const financeParChantier = {};
    preparation.chantiers.forEach((c) => {
      const ph = donnees.donneesFinance?.phasagesParChantier?.[c.id];
      if (ph) financeParChantier[c.id] = entreesFinanceChantier(donnees.donneesFinance, ph, { aujourdhui: date, chantier: chParId.get(String(c.id)) || null });
    });
    // Tâche 5c : bases recalées enregistrées (Briollay : base de l'intervenante
    // au 30/11/26) ; base attendue (avancement vide) → « à reprendre ».
    const bases = basesPourCalcul(donnees.bases || [], preparation.baseRequise);
    const calculee = calculerSituationAvancement({
      dateSituation: date, operations: preparation.operations, chantiers: preparation.chantiers, devis: preparation.devis,
      financeParChantier, journalParChantier: donnees.journalParChantier, facturesProgbat: donnees.factures,
      situationPrecedente, basesRecalees: bases.basesRecalees, baseRequise: bases.baseRequise,
    });
    // Tâche 3c : lignes manuelles, valeurs forcées, chantiers finis.
    return completerSituation(calculee, { forcages: saisiesLues.forcages, lignesManuelles: saisiesLues.lignesManuelles,
      operations: preparation.operations, chantiersFinis: preparation.chantiersFinis });
  }, [figee, donnees, preparation, date, etatPrecedente, situationPrecedente, etatSaisies, saisiesLues]);

  // Situation validée : relue depuis ses valeurs figées, jamais recalculée.
  const lueFigee = figee ? figees[String(versionAffichee.id)] : null;
  const situationFigee = useMemo(() => {
    if (!figee || !lueFigee || lueFigee.erreur) return null;
    const prec = (versions || []).find((v) => String(v.id) === String(versionAffichee.situation_precedente_id));
    return reconstruireSituation({ version: versionAffichee, lignes: lueFigee.lignes, valeurs: lueFigee.valeurs, datePrecedente: prec?.date_situation || null });
  }, [figee, lueFigee, versions, versionAffichee]);
  const affichee = figee ? situationFigee : situation;

  // Tâche 2 : contrôles avant réunion (controlesSituation.mjs), sur un brouillon.
  // États des chantiers au début de la période et à la date : même chemin que
  // la colonne E (etatChantierALaDate → relevé journalier).
  const [surbrillance, setSurbrillance] = useState(null);
  const controles = useMemo(() => {
    if (!situation || !donnees || !preparation) return null;
    const chParId = new Map(donnees.chantiers.map((c) => [String(c.id), c]));
    const debut = dateDebutPeriode(date, situationPrecedente);
    const etatsParChantier = {};
    preparation.chantiers.forEach((c) => {
      const ph = donnees.donneesFinance?.phasagesParChantier?.[c.id];
      const journal = donnees.journalParChantier?.[c.id] || [];
      const a = (d) => etatChantierALaDate({ inputs: ph ? entreesFinanceChantier(donnees.donneesFinance, ph, { aujourdhui: d, chantier: chParId.get(String(c.id)) || null }) : null, journal, date: d });
      etatsParChantier[c.id] = { debut: a(debut), fin: a(date) };
    });
    return controlerSituation({ situation, preparation, etatsParChantier, chantiers: donnees.chantiers, factures: donnees.factures,
      situationPrecedente, debutPeriode: debut });
  }, [situation, donnees, preparation, date, situationPrecedente]);
  const allerLigne = (cle) => {
    const tr = document.querySelector(`tr[data-cle="${CSS.escape(cle)}"]`);
    if (tr) tr.scrollIntoView({ behavior: "smooth", block: "center" });
    setSurbrillance(cle);
    setTimeout(() => setSurbrillance((s) => (s === cle ? null : s)), 4000);
  };
  const ouvrirListe = (cible) => {
    const el = document.getElementById(`liste-${cible}`);
    if (el) { el.open = true; el.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  const exporter = async () => {
    if (!affichee || exportEtat.enCours) return;
    setExportEtat({ enCours: true, erreur: null, fichier: null });
    try {
      const fichier = await telechargerSituationExcel(affichee, !figee);
      setExportEtat({ enCours: false, erreur: null, fichier, provisoire: !figee });
    } catch (e) {
      setExportEtat({ enCours: false, erreur: e?.message || String(e), fichier: null });
    }
  };
  // Changer de date (ou de version, dans le sélecteur) efface les messages.
  const effacerMessages = () => {
    setExportEtat({ enCours: false, erreur: null, fichier: null });
    setAction((a) => (a.enCours ? a : { enCours: null, erreur: null, message: null }));
  };
  useEffect(effacerMessages, [date]);

  // ── Valider / corriger ──
  const validationPossible = !figee && !!situation && !!versions && !erreurVersions && etatPrecedente !== "erreur"
    && etatSaisies === "prete" && !erreurLitiges && !(donnees?.erreurs?.length) && !action.enCours;
  const raisonValidationImpossible = erreurVersions ? "situations enregistrées illisibles"
    : etatSaisies === "erreur" ? "valeurs forcées ou lignes saisies à la main illisibles"
    : erreurLitiges ? "chantiers en litige illisibles"
    : etatPrecedente === "erreur" ? "situation précédente illisible (colonne D)"
      : donnees?.erreurs?.length ? "données incomplètes : on ne fige pas un tableau peut-être faux" : null;
  const valider = async () => {
    if (!validationPossible) return;
    const corrigee = Number(versionAffichee?.version) > 1;
    const texte = `Valider la situation au ${dateSituationFr(date)}${corrigee ? ` (version corrigée ${versionAffichee.version})` : ""} ?\n\n`
      + "Toutes les valeurs affichées seront enregistrées, avec votre nom et l'heure, et ne bougeront plus, même si un avancement passé est corrigé ensuite.\n"
      + (corrigee ? `La version ${etatAffichee?.corrige ?? "précédente"} sera marquée « remplacée » et restera consultable.\n` : "")
      + "Pour changer ensuite une situation validée, il faudra créer une version corrigée.";
    if (!window.confirm(texte)) return;
    setAction({ enCours: "valider", erreur: null, message: null });
    try {
      const v = await validerSituation({ date, situation, precedenteId: precedente?.version?.id || null });
      setChoixVersion({ date, id: v.id });
      setAction({ enCours: null, erreur: null, message: `Situation au ${dateSituationFr(date)} validée (version ${v.version}) : ses valeurs sont enregistrées et ne bougeront plus.` });
    } catch (e) {
      setAction({ enCours: null, erreur: e?.message || String(e), message: null });
    }
    setRechargement((n) => n + 1);
  };
  const correction = figee ? peutCorriger(versionAffichee, versions) : { possible: false, raison: null };
  const corriger = async () => {
    if (!correction.possible || action.enCours) return;
    const texte = `Créer une version corrigée de la situation au ${dateSituationFr(date)} ?\n\n`
      + `La version ${versionAffichee.version} validée reste enregistrée et consultable. La version ${Number(versionAffichee.version) + 1} est un brouillon, recalculé avec les données d'aujourd'hui ; elle ne remplacera la version ${versionAffichee.version} qu'une fois validée à son tour.`;
    if (!window.confirm(texte)) return;
    setAction({ enCours: "corriger", erreur: null, message: null });
    try {
      const { version: v, copie, erreurCopie } = await creerVersionCorrigeeAvecSaisies(versionAffichee);
      setChoixVersion({ date, id: v.id });
      if (erreurCopie) setAction({ enCours: null, erreur: `Version corrigée ${v.version} créée (brouillon), MAIS les valeurs forcées et lignes saisies à la main de la version ${versionAffichee.version} n'ont pas toutes été recopiées : ${erreurCopie}. Vérifiez-les avant de valider.`, message: null });
      else setAction({ enCours: null, erreur: null, message: `Version corrigée ${v.version} créée (brouillon)${copie.forcages || copie.lignesManuelles ? `, avec ${copie.forcages} valeur${copie.forcages > 1 ? "s" : ""} forcée${copie.forcages > 1 ? "s" : ""} et ${copie.lignesManuelles} ligne${copie.lignesManuelles > 1 ? "s" : ""} saisie${copie.lignesManuelles > 1 ? "s" : ""} à la main recopiées` : ""} : vérifiez les chiffres puis validez-la.` });
    } catch (e) {
      setAction({ enCours: null, erreur: e?.message || String(e), message: null });
    }
    setRechargement((n) => n + 1);
  };

  // ── Saisies du brouillon (tâche 3c) ──
  const modifiable = !figee && !!versions && !erreurVersions && etatSaisies === "prete" && !action.enCours;
  const raisonNonModifiable = figee ? "Situation validée : elle ne se modifie plus (créez une version corrigée)." : etatSaisies === "erreur" ? `Saisies illisibles : ${saisiesLues?.erreur}.` : null;
  const apresSaisie = (b) => {
    if (b && (!brouillonAffiche || String(b.id) !== String(brouillonAffiche.id))) { setChoixVersion({ date, id: b.id }); setRechargement((n) => n + 1); }
    setRechargementSaisies((n) => n + 1);
  };
  const forcagesDe = (cle) => (saisiesLues?.forcages || []).filter((f) => String(f.cle_ligne) === String(cle));
  const ouvrirForcage = (l, col) => {
    if (!modifiable) return;
    if (l.saisieManuelle) { setEditionManuelle(String(l.cle).slice("manuelle:".length)); document.getElementById("panneau-lignes-manuelles")?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    const intitule = affichee?.colonnes.find((c) => c.cle === col)?.intitule || col;
    setCibleForcage({ ligne: l, colonne: col, intitule, forcage: forcagesDe(l.cle).find((f) => f.colonne === col) || null });
  };
  const sid = brouillonAffiche?.id || null;
  const nbAReprendre = !figee && precedenteLue && !precedenteLue.erreur ? lignesManuellesAReprendre(precedenteLue.lignes, precedenteLue.valeurs).length : 0;

  const rangeeLigne = (l) => (
    <React.Fragment key={l.cle}>
      <tr data-cle={l.cle} style={surbrillance === l.cle ? { background: "rgba(245,166,35,0.22)", outline: "2px solid #f5a623", transition: "background 0.3s" } : undefined}>
        {affichee.colonnes.map((c) => {
          const forcee = (l.forcees || []).find((f) => f.colonne === c.cle) || null;
          const cliquable = modifiable && (l.saisieManuelle || COLONNES_FORCABLES.includes(c.cle));
          return <Case key={c.cle} T={T} col={c.cle} v={l.cellules[c.cle]} forcee={forcee} badge={c.cle === "B" && l.saisieManuelle ? "saisie manuelle" : null}
            onClick={cliquable ? () => ouvrirForcage(l, c.cle) : null} />;
        })}
      </tr>
      {l.noteLitige && <tr><td /><td colSpan={17} style={{ padding: "2px 8px 6px", fontSize: 11.5, fontStyle: "italic", color: T.textSub, borderBottom: `1px solid ${T.border}` }}>{l.noteLitige}</td></tr>}
    </React.Fragment>
  );

  const th = { padding: "8px 8px", fontSize: 10.5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, borderBottom: `1px solid ${T.border}`, verticalAlign: "bottom", background: T.surface };
  const nbChantiers = affichee ? new Set(affichee.groupes.flatMap((g) => g.lignes.map((l) => l.chantierId))).size : 0;
  const precedenteAffichee = figee ? (versions || []).find((v) => String(v.id) === String(versionAffichee.situation_precedente_id)) : null;
  const encadre = (couleur) => ({ padding: 12, borderRadius: 12, border: `1px solid ${couleur}55`, background: `${couleur}10`, marginBottom: 12, fontSize: 13, color: T.text, display: "flex", gap: 10, alignItems: "flex-start" });

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <label style={{ fontSize: 13, fontWeight: 800, color: T.text, display: "inline-flex", alignItems: "center", gap: 8 }}>
          Situation au
          <select value={date || ""} onChange={(e) => setDate(e.target.value)}
            style={{ background: T.bg, color: T.text, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "7px 10px", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>
            {dates.map((d) => <option key={d} value={d}>{dateSituationFr(d)}</option>)}
          </select>
        </label>
        {versionsDate.length > 0 && (
          <label style={{ fontSize: 13, fontWeight: 800, color: T.text, display: "inline-flex", alignItems: "center", gap: 8 }}>
            Version
            <select value={versionAffichee ? String(versionAffichee.id) : ""} onChange={(e) => { setChoixVersion({ date, id: e.target.value }); effacerMessages(); }}
              style={{ background: T.bg, color: T.text, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "7px 10px", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>
              {versionsDate.map((v) => <option key={v.id} value={String(v.id)}>{etatVersion(v, versions).libelle}</option>)}
            </select>
          </label>
        )}
        <span style={{ fontSize: 12, color: T.textSub, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon as={Info} size={13} /> {figee
            ? "Situation validée : valeurs enregistrées, affichées telles quelles. Survolez une case pour voir d'où venait le chiffre."
            : "Brouillon calculé par l'application, arrêté au soir de la date choisie, recalculé à chaque ouverture. Survolez une case pour voir d'où vient le chiffre."}
        </span>
        <div style={{ marginLeft: "auto", display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
          {!figee && (
            <button type="button" onClick={valider} disabled={!validationPossible}
              title={validationPossible ? "Enregistre toutes les valeurs affichées : la situation ne bougera plus." : raisonValidationImpossible || "Disponible une fois le tableau chargé."}
              style={bouton(T, validationPossible, "#22a06b")}>
              <Icon as={CheckCircle2} size={14} /> {action.enCours === "valider" ? "Validation en cours…" : "Valider la situation"}
            </button>
          )}
          {figee && correction.possible && (
            <button type="button" onClick={corriger} disabled={!!action.enCours}
              title="Crée une nouvelle version, en brouillon recalculé ; la version validée reste consultable."
              style={bouton(T, !action.enCours, acc.accent)}>
              <Icon as={GitBranch} size={14} /> {action.enCours === "corriger" ? "Création…" : "Créer une version corrigée"}
            </button>
          )}
          <button type="button" onClick={exporter} disabled={!affichee || exportEtat.enCours}
            title={!affichee ? "Disponible une fois le tableau chargé." : figee ? "Télécharge la situation validée au format du classeur de l'intervenante." : "Télécharge le tableau de cette situation au format du classeur de l'intervenante (marqué PROVISOIRE : la situation n'est pas encore validée)."}
            style={bouton(T, !!affichee && !exportEtat.enCours, acc.accent)}>
            <Icon as={FileSpreadsheet} size={14} /> {exportEtat.enCours ? "Préparation du fichier Excel…" : "Exporter en Excel"}
          </button>
        </div>
      </div>

      {action.erreur && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12, fontSize: 13 }}>{action.erreur}</div>}
      {action.message && <div style={{ padding: 10, borderRadius: 12, border: "1px solid #22a06b55", color: "#22a06b", marginBottom: 12, fontSize: 13, fontWeight: 700 }}>{action.message}</div>}
      {erreurVersions && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12, fontSize: 13 }}>Situations enregistrées illisibles : {erreurVersions}. La colonne D (situation précédente) est inconnue et la validation est indisponible.</div>}

      {figee && etatAffichee && (
        <div style={encadre("#22a06b")}>
          <Icon as={Lock} size={16} />
          <div>
            <div style={{ fontWeight: 800 }}>Situation au {dateSituationFr(date)} — version {versionAffichee.version}, {mentionValidation(versionAffichee)}.</div>
            <div style={{ color: T.textSub, marginTop: 4 }}>
              Valeurs enregistrées à la validation : elles ne bougent plus et ne sont pas recalculées. Cette situation ne peut plus être modifiée ici.
              {etatAffichee.corrige ? ` Version corrigée de la version ${etatAffichee.corrige}.` : ""}
              {precedenteAffichee ? ` Colonne D : situation validée du ${dateSituationFr(precedenteAffichee.date_situation)} (version ${precedenteAffichee.version}).` : " Colonne D : aucune situation validée avant cette date."}
            </div>
            {etatAffichee.remplaceePar && <div style={{ marginTop: 4, fontWeight: 800, color: "#f5a623" }}>Remplacée par la version {etatAffichee.remplaceePar} : cette version reste consultable, mais c'est la version {etatAffichee.remplaceePar} qui compte.</div>}
            {etatAffichee.correctionEnPreparation && <div style={{ marginTop: 4, color: T.textSub }}>Une version corrigée (version {etatAffichee.correctionEnPreparation}) est en préparation : choisissez-la dans « Version ».</div>}
          </div>
        </div>
      )}
      {!figee && versions && (
        <div style={encadre("#5b9cf6")}>
          <Icon as={Info} size={16} />
          <div>
            <div style={{ fontWeight: 800 }}>
              {Number(versionAffichee?.version) > 1
                ? `Version corrigée ${versionAffichee.version} en préparation (brouillon) : elle remplacera la version ${etatAffichee?.corrige ?? "validée"} une fois validée.`
                : "Brouillon : rien n'est enregistré tant que la situation n'est pas validée."}
            </div>
            <div style={{ color: T.textSub, marginTop: 4 }}>
              {etatPrecedente === "erreur" && precedenteLue?.erreur ? `Colonne D inconnue : la situation précédente validée est illisible (${precedenteLue.erreur}).` : precedente?.mention}
            </div>
            <div style={{ color: T.textSub, marginTop: 4 }}>
              Cliquez une case pour forcer sa valeur (motif obligatoire) ; lignes saisies à la main et chantiers en litige sous le tableau.
              {situation && (situation.nbValeursForcees || situation.nbLignesManuelles) ? ` Ce brouillon compte ${situation.nbValeursForcees} valeur${situation.nbValeursForcees > 1 ? "s" : ""} forcée${situation.nbValeursForcees > 1 ? "s" : ""} et ${situation.nbLignesManuelles} ligne${situation.nbLignesManuelles > 1 ? "s" : ""} saisie${situation.nbLignesManuelles > 1 ? "s" : ""} à la main.` : ""}
              {etatSaisies === "erreur" ? ` Valeurs forcées et lignes saisies à la main illisibles : ${saisiesLues?.erreur}. Le tableau n'est pas affiché pour ne pas montrer des chiffres sans elles.` : ""}
            </div>
          </div>
        </div>
      )}
      {exportEtat.erreur && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12, fontSize: 13 }}>Export Excel impossible : {exportEtat.erreur}. Le tableau à l'écran reste juste ; réessayez, et si l'erreur revient, signalez-la.</div>}
      {exportEtat.fichier && <div style={{ padding: 10, borderRadius: 12, border: `1px solid ${T.border}`, color: T.textSub, marginBottom: 12, fontSize: 12.5 }}>Fichier {exportEtat.fichier} téléchargé{exportEtat.provisoire ? ", marqué PROVISOIRE (situation pas encore validée)" : " (situation validée)"}.</div>}

      {erreurLecture && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12 }}>Lecture impossible : {erreurLecture}</div>}
      {!figee && donnees?.erreurs?.length > 0 && (
        <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12, fontSize: 13 }}>
          Données incomplètes — le tableau ci-dessous peut être faux : {donnees.erreurs.join(" ; ")}
        </div>
      )}
      {figee && lueFigee?.erreur && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12 }}>Situation validée illisible : {lueFigee.erreur}</div>}
      {figee && !lueFigee && <div style={{ padding: 24, color: T.textSub }}>Lecture de la situation validée…</div>}
      {!figee && !donnees && !erreurLecture && <div style={{ padding: 24, color: T.textSub }}>Chargement des chantiers, devis, factures et du journal d'avancement…</div>}

      {affichee && (
        <>
          <div className="ef-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 16 }}>
            <Carte T={T} icon={Clock} couleur="#5b9cf6" libelle="Chantiers suivis" v={nbChantiers} detail={`${affichee.total.nbLignes} ligne${affichee.total.nbLignes > 1 ? "s" : ""} de devis`} />
            <Carte T={T} icon={Euro} couleur="#ff9a4d" libelle="Total marchés HT" v={affichee.total.cellules.C} col="C" />
            <Carte T={T} icon={TrendingUp} couleur="#22c55e" libelle="Production de la période" v={affichee.total.cellules.I} col="I" />
            <Carte T={T} icon={Calculator} couleur={acc.accent} libelle="Total à provisionner" v={affichee.totalAProvisionner} col="Q" />
          </div>

          {!figee && <BandeauControlesSituation T={T} controles={controles} onAllerLigne={allerLigne} onOuvrirListe={ouvrirListe} />}
          {figee && <div style={{ fontSize: 12, color: T.textSub, marginBottom: 10 }}>Les contrôles « À vérifier avant la réunion » portent sur un brouillon : une situation validée ne se contrôle plus (pour la changer, créez une version corrigée).</div>}

          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: 12, boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)" }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1800 }}>
                <thead>
                  <tr>
                    {affichee.colonnes.map((c) => (
                      <th key={c.cle} style={{ ...th, textAlign: FORMAT_COLONNE[c.cle] === "texte" ? "left" : "right" }} title={`Colonne ${c.cle}`}>
                        <div style={{ fontSize: 9.5, opacity: 0.7 }}>{c.cle}</div>{c.intitule}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {affichee.groupes.map((g) => (
                    <React.Fragment key={g.id}>
                      <tr><td colSpan={18} style={{ padding: "10px 8px 6px", fontSize: 12, fontWeight: 900, letterSpacing: 0.8, textTransform: "uppercase", color: acc.accent, background: `${acc.accent}10`, borderBottom: `1px solid ${T.border}` }}>{g.nom}</td></tr>
                      {g.lignes.map((l) => rangeeLigne(l))}
                      <tr style={{ background: T.bg }}>
                        {affichee.colonnes.map((c) => (c.cle === "B"
                          ? <td key="B" style={{ padding: "6px 8px", fontSize: 12, fontWeight: 800, color: T.textSub, borderBottom: `1px solid ${T.border}` }}>Sous-total {g.nom}</td>
                          : c.cle === "A" ? <td key="A" style={{ borderBottom: `1px solid ${T.border}` }} />
                            : <Case key={c.cle} T={T} col={c.cle} v={g.sousTotal.cellules[c.cle]} fort />))}
                      </tr>
                    </React.Fragment>
                  ))}
                  <tr style={{ background: `${acc.accent}18` }}>
                    {affichee.colonnes.map((c) => (c.cle === "B"
                      ? <td key="B" style={{ padding: "8px", fontSize: 13, fontWeight: 900, color: T.text, borderBottom: `1px solid ${T.border}` }}>TOTAL</td>
                      : c.cle === "A" ? <td key="A" style={{ borderBottom: `1px solid ${T.border}` }} />
                        : <Case key={c.cle} T={T} col={c.cle} v={affichee.total.cellules[c.cle]} fort />))}
                  </tr>
                  <tr>
                    <td colSpan={16} style={{ padding: "8px", fontSize: 13, fontWeight: 900, textAlign: "right", color: T.text }}>TOTAL À PROVISIONNER</td>
                    <Case T={T} col="Q" v={affichee.totalAProvisionner} fort />
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ marginTop: 14, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 14px" }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: T.text }}>Litiges / protocole en cours</div>
            <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>Ce bloc n'est pas compté dans le total à provisionner.{affichee.litiges.groupes.length === 0 ? " Aucun chantier en litige à cette date." : ""}</div>
            {affichee.litiges.groupes.length > 0 && (
              <div style={{ overflowX: "auto", marginTop: 8 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1800 }}>
                  <tbody>
                    {affichee.litiges.groupes.map((g) => (
                      <React.Fragment key={g.id}>
                        <tr><td colSpan={18} style={{ padding: "8px 8px 4px", fontSize: 12, fontWeight: 900, textTransform: "uppercase", color: T.textSub, borderBottom: `1px solid ${T.border}` }}>{g.nom}</td></tr>
                        {g.lignes.map((l) => rangeeLigne(l))}
                      </React.Fragment>
                    ))}
                    <tr style={{ background: T.bg }}>
                      {affichee.colonnes.map((c) => (c.cle === "B"
                        ? <td key="B" style={{ padding: "8px", fontSize: 12.5, fontWeight: 900, color: T.text, borderBottom: `1px solid ${T.border}` }}>TOTAL LITIGES (hors total à provisionner)</td>
                        : c.cle === "A" ? <td key="A" style={{ borderBottom: `1px solid ${T.border}` }} />
                          : <Case key={c.cle} T={T} col={c.cle} v={affichee.litiges.total.cellules[c.cle]} fort />))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <ListeChantiersFinis T={T} situation={affichee} />
          {!figee && (
            <PanneauLignesManuelles T={T} acc={acc} lignes={saisiesLues?.lignesManuelles || []} operations={preparation?.operations || []}
              modifiable={modifiable} raison={raisonNonModifiable} edition={editionManuelle} setEdition={setEditionManuelle} nbAReprendre={nbAReprendre}
              onAjouter={async (champs) => apresSaisie(await ajouterLigneManuelle({ date, situationId: sid, champs }))}
              onModifier={async (l, champs) => { await modifierLigneManuelle({ situationId: sid, id: l.id, champs }); apresSaisie(null); }}
              onSupprimer={async (l) => { await supprimerLigneManuelle({ situationId: sid, id: l.id }); apresSaisie(null); }}
              onReprendre={async () => apresSaisie((await reprendreLignesManuelles({ date, situationId: sid, precedente: precedenteLue })).brouillon)} />
          )}

          <PanneauLitiges T={T} acc={acc} litiges={litigesLus} erreur={erreurLitiges} chantiers={donnees?.chantiers || []} aujourdhui={aujourdhui}
            onMarquer={async (f) => { await marquerLitige({ chantierId: f.chantierId, du: f.du, motif: f.motif }); setRechargementLitiges((n) => n + 1); }}
            onLever={async (l, au) => { await leverLitige({ litige: l, au }); setRechargementLitiges((n) => n + 1); }} />

          {cibleForcage && (
            <ModaleForcage T={T} cible={cibleForcage} onFermer={() => setCibleForcage(null)}
              onForcer={async ({ saisie, motif }) => apresSaisie(await forcerCase({ date, situationId: sid, cleLigne: cibleForcage.ligne.cle, colonne: cibleForcage.colonne, saisie, motif }))}
              onRetirer={async (f) => { await retirerForcage({ situationId: sid, forcageId: f.id }); apresSaisie(null); }} />
          )}

          {!figee && preparation && (
            <>
              <ListeDevis T={T} id="liste-devis_non_rattaches" titre="Devis signés non rattachés à un chantier de l'application" lignes={preparation.nonRattaches}
                aide="Devis acceptés dans ProGBat que l'application ne sait pas rattacher sans ambiguïté (ni facture, ni chantier ou affaire ProGBat lié à un chantier). Ils ne sont pas dans le tableau. Survolez une ligne pour le détail." />
              <ListeDevis T={T} id="liste-devis_hors_tableau" titre="Devis signés rattachés à un chantier hors du tableau" lignes={preparation.horsTableau} colonneChantier
                aide="Devis acceptés rattachés à un chantier terminé, à l'étude ou archivé : ils ne sont pas dans le tableau des chantiers en cours." />
            </>
          )}
        </>
      )}
    </div>
  );
}
