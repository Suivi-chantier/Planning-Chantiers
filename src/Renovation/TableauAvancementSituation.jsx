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
// Tant que les situations ne sont pas enregistrées (tâches 3a à 3c) : pas de
// situation précédente validée (colonne D), pas de base recalée (Briollay :
// « base intervenante à reprendre »), aucun chantier marqué en litige.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { RADIUS } from "../constants";
import { Icon } from "../ui";
import { Clock, Euro, TrendingUp, Calculator, Info, FileSpreadsheet } from "lucide-react";
import { calculerSituationAvancement, etatChantierALaDate, ETAT_VALEUR } from "./situationAvancement.js";
import { controlerSituation, dateDebutPeriode } from "./controlesSituation.js";
import BandeauControlesSituation from "./BandeauControlesSituation.jsx";
import { preparerSituation, datesSituation, dateSituationParDefaut, dateSituationFr } from "./situationAvancementDonnees.js";
import { entreesFinanceChantier } from "./financeOperations.js";
import { chargerDonneesSituation } from "./situationAvancementLecture.js";

// Export Excel (tâche 4b). Tant que la validation des situations (tâche 3b)
// n'existe pas, toute situation est un brouillon : le fichier porte la mention
// PROVISOIRE. La liste des chantiers finis (tâche 3c) n'est pas encore
// construite : la feuille « CHANTIERS FINIS » le dit en toutes lettres.
const EXPORT_PROVISOIRE = true;
const MOTIF_FINIS_A_VENIR = "Liste des chantiers finis pas encore construite par l'application : elle arrivera dans une prochaine version. Cette feuille vide ne veut PAS dire qu'aucun chantier n'est fini.";

/** Télécharge la situation en Excel. exceljs est lourd : façade chargée au clic seulement. */
async function telechargerSituationExcel(situation) {
  const { exporterSituationExcel } = await import("./exportSituationExcel.js");
  const { buffer, nomFichier } = await exporterSituationExcel({ situation, chantiersFinis: [], motifChantiersFinis: MOTIF_FINIS_A_VENIR, provisoire: EXPORT_PROVISOIRE });
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomFichier;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return nomFichier;
}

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
function Case({ T, col, v, fort = false }) {
  const num = FORMAT_COLONNE[col] !== "texte";
  const base = { padding: "6px 8px", fontSize: 12.5, borderBottom: `1px solid ${T.border}`, textAlign: num ? "right" : "left", verticalAlign: "top", whiteSpace: col === "B" ? "normal" : "nowrap", minWidth: col === "B" ? 220 : undefined };
  if (!v) return <td style={base} />;
  if (v.etat === ETAT_VALEUR.CONNUE || v.etat === ETAT_VALEUR.PARTIELLE) {
    const partielle = v.etat === ETAT_VALEUR.PARTIELLE;
    const negatif = typeof v.valeur === "number" && v.valeur < 0;
    return (
      <td style={{ ...base, fontWeight: fort ? 800 : 500, color: negatif ? "#e5484d" : T.text, cursor: "help" }} title={partielle ? `${v.motif}. ${v.source || ""}` : v.source || ""}>
        {formater(col, v.valeur)}
        {partielle && <span style={{ marginLeft: 4, fontSize: 10, fontWeight: 800, color: "#f5a623" }}>partiel</span>}
      </td>
    );
  }
  // Inconnue ou sans objet : le motif, jamais 0.
  const sansObjet = v.etat === ETAT_VALEUR.NON_APPLICABLE;
  const texte = sansObjet && (col === "G" || col === "J") ? "—" : sansObjet && v.code === "heures_sur_ligne_principale" ? "Pas de détail" : v.motif || "inconnu";
  return (
    <td style={{ ...base, fontStyle: "italic", fontSize: 11.5, color: sansObjet ? T.textMuted : "#f5a623", cursor: "help", whiteSpace: "normal", minWidth: num ? 90 : base.minWidth }} title={v.source || v.motif || ""}>
      {texte}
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

export default function TableauAvancementSituation({ T, acc }) {
  const aujourdhui = useMemo(() => aujourdhuiParis(), []);
  const dates = useMemo(() => datesSituation(aujourdhui, 24), [aujourdhui]);
  const [date, setDate] = useState(() => dateSituationParDefaut(aujourdhui));
  const [donnees, setDonnees] = useState(null);
  const [erreurLecture, setErreurLecture] = useState(null);
  const [exportEtat, setExportEtat] = useState({ enCours: false, erreur: null, fichier: null });

  useEffect(() => {
    let actif = true;
    chargerDonneesSituation()
      .then((d) => { if (actif) setDonnees(d); })
      .catch((e) => { if (actif) setErreurLecture(e?.message || String(e)); });
    return () => { actif = false; };
  }, []);

  const preparation = useMemo(() => (donnees && date ? preparerSituation({
    devis: donnees.devis, chantiers: donnees.chantiers, operations: donnees.operations, factures: donnees.factures, dateSituation: date,
  }) : null), [donnees, date]);

  const situation = useMemo(() => {
    if (!donnees || !preparation) return null;
    const chParId = new Map(donnees.chantiers.map((c) => [String(c.id), c]));
    const financeParChantier = {};
    preparation.chantiers.forEach((c) => {
      const ph = donnees.donneesFinance?.phasagesParChantier?.[c.id];
      if (ph) financeParChantier[c.id] = entreesFinanceChantier(donnees.donneesFinance, ph, { aujourdhui: date, chantier: chParId.get(String(c.id)) || null });
    });
    return calculerSituationAvancement({
      dateSituation: date, operations: preparation.operations, chantiers: preparation.chantiers, devis: preparation.devis,
      financeParChantier, journalParChantier: donnees.journalParChantier, facturesProgbat: donnees.factures,
      // Tâches 3a à 3c : situations validées, bases recalées et litiges pas encore enregistrés.
      situationPrecedente: null, basesRecalees: [], baseRequise: preparation.baseRequise,
    });
  }, [donnees, preparation, date]);

  // Tâche 2 : contrôles avant réunion (controlesSituation.mjs). États des
  // chantiers au début de la période et à la date : même chemin que la
  // colonne E (etatChantierALaDate → relevé journalier).
  const [surbrillance, setSurbrillance] = useState(null);
  const controles = useMemo(() => {
    if (!situation || !donnees || !preparation) return null;
    const chParId = new Map(donnees.chantiers.map((c) => [String(c.id), c]));
    const debut = dateDebutPeriode(date, null);
    const etatsParChantier = {};
    preparation.chantiers.forEach((c) => {
      const ph = donnees.donneesFinance?.phasagesParChantier?.[c.id];
      const journal = donnees.journalParChantier?.[c.id] || [];
      const a = (d) => etatChantierALaDate({ inputs: ph ? entreesFinanceChantier(donnees.donneesFinance, ph, { aujourdhui: d, chantier: chParId.get(String(c.id)) || null }) : null, journal, date: d });
      etatsParChantier[c.id] = { debut: a(debut), fin: a(date) };
    });
    return controlerSituation({ situation, preparation, etatsParChantier, chantiers: donnees.chantiers, factures: donnees.factures,
      situationPrecedente: null, debutPeriode: debut });
  }, [situation, donnees, preparation, date]);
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
    if (!situation || exportEtat.enCours) return;
    setExportEtat({ enCours: true, erreur: null, fichier: null });
    try {
      const fichier = await telechargerSituationExcel(situation);
      setExportEtat({ enCours: false, erreur: null, fichier });
    } catch (e) {
      setExportEtat({ enCours: false, erreur: e?.message || String(e), fichier: null });
    }
  };
  // Changer de date efface le message du dernier export.
  useEffect(() => { setExportEtat({ enCours: false, erreur: null, fichier: null }); }, [date]);

  const th = { padding: "8px 8px", fontSize: 10.5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, borderBottom: `1px solid ${T.border}`, verticalAlign: "bottom", background: T.surface };
  const nbChantiers = situation ? new Set(situation.groupes.flatMap((g) => g.lignes.map((l) => l.chantierId))).size : 0;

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
        <span style={{ fontSize: 12, color: T.textSub, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon as={Info} size={13} /> Tableau calculé par l'application, en lecture seule, arrêté au soir de la date choisie. Survolez une case pour voir d'où vient le chiffre.
        </span>
        <button type="button" onClick={exporter} disabled={!situation || exportEtat.enCours}
          title={situation ? "Télécharge le tableau de cette situation au format du classeur de l'intervenante (marqué PROVISOIRE : la situation n'est pas encore validée)." : "Disponible une fois le tableau chargé."}
          style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: RADIUS.md, border: `1px solid ${acc.accent}`, background: situation && !exportEtat.enCours ? acc.accent : T.bg, color: situation && !exportEtat.enCours ? "#fff" : T.textSub, fontFamily: "inherit", fontSize: 13, fontWeight: 800, cursor: situation && !exportEtat.enCours ? "pointer" : "default" }}>
          <Icon as={FileSpreadsheet} size={14} /> {exportEtat.enCours ? "Préparation du fichier Excel…" : "Exporter en Excel"}
        </button>
      </div>
      {exportEtat.erreur && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12, fontSize: 13 }}>Export Excel impossible : {exportEtat.erreur}. Le tableau à l'écran reste juste ; réessayez, et si l'erreur revient, signalez-la.</div>}
      {exportEtat.fichier && <div style={{ padding: 10, borderRadius: 12, border: `1px solid ${T.border}`, color: T.textSub, marginBottom: 12, fontSize: 12.5 }}>Fichier {exportEtat.fichier} téléchargé, marqué PROVISOIRE (situation pas encore validée). La feuille « CHANTIERS FINIS » indique que cette liste arrive dans une prochaine version.</div>}

      {erreurLecture && <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12 }}>Lecture impossible : {erreurLecture}</div>}
      {donnees?.erreurs?.length > 0 && (
        <div style={{ padding: 12, borderRadius: 12, border: "1px solid #e5484d55", color: "#e5484d", marginBottom: 12, fontSize: 13 }}>
          Données incomplètes — le tableau ci-dessous peut être faux : {donnees.erreurs.join(" ; ")}
        </div>
      )}
      {!donnees && !erreurLecture && <div style={{ padding: 24, color: T.textSub }}>Chargement des chantiers, devis, factures et du journal d'avancement…</div>}

      {situation && (
        <>
          <div className="ef-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 16 }}>
            <Carte T={T} icon={Clock} couleur="#5b9cf6" libelle="Chantiers suivis" v={nbChantiers} detail={`${situation.total.nbLignes} ligne${situation.total.nbLignes > 1 ? "s" : ""} de devis`} />
            <Carte T={T} icon={Euro} couleur="#ff9a4d" libelle="Total marchés HT" v={situation.total.cellules.C} col="C" />
            <Carte T={T} icon={TrendingUp} couleur="#22c55e" libelle="Production de la période" v={situation.total.cellules.I} col="I" />
            <Carte T={T} icon={Calculator} couleur={acc.accent} libelle="Total à provisionner" v={situation.totalAProvisionner} col="Q" />
          </div>

          <BandeauControlesSituation T={T} controles={controles} onAllerLigne={allerLigne} onOuvrirListe={ouvrirListe} />

          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: 12, boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)" }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1800 }}>
                <thead>
                  <tr>
                    {situation.colonnes.map((c) => (
                      <th key={c.cle} style={{ ...th, textAlign: FORMAT_COLONNE[c.cle] === "texte" ? "left" : "right" }} title={`Colonne ${c.cle}`}>
                        <div style={{ fontSize: 9.5, opacity: 0.7 }}>{c.cle}</div>{c.intitule}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {situation.groupes.map((g) => (
                    <React.Fragment key={g.id}>
                      <tr><td colSpan={18} style={{ padding: "10px 8px 6px", fontSize: 12, fontWeight: 900, letterSpacing: 0.8, textTransform: "uppercase", color: acc.accent, background: `${acc.accent}10`, borderBottom: `1px solid ${T.border}` }}>{g.nom}</td></tr>
                      {g.lignes.map((l) => (
                        <tr key={l.cle} data-cle={l.cle} style={surbrillance === l.cle ? { background: "rgba(245,166,35,0.22)", outline: "2px solid #f5a623", transition: "background 0.3s" } : undefined}>
                          {situation.colonnes.map((c) => <Case key={c.cle} T={T} col={c.cle} v={l.cellules[c.cle]} />)}
                        </tr>
                      ))}
                      <tr style={{ background: T.bg }}>
                        {situation.colonnes.map((c) => (c.cle === "B"
                          ? <td key="B" style={{ padding: "6px 8px", fontSize: 12, fontWeight: 800, color: T.textSub, borderBottom: `1px solid ${T.border}` }}>Sous-total {g.nom}</td>
                          : c.cle === "A" ? <td key="A" style={{ borderBottom: `1px solid ${T.border}` }} />
                            : <Case key={c.cle} T={T} col={c.cle} v={g.sousTotal.cellules[c.cle]} fort />))}
                      </tr>
                    </React.Fragment>
                  ))}
                  <tr style={{ background: `${acc.accent}18` }}>
                    {situation.colonnes.map((c) => (c.cle === "B"
                      ? <td key="B" style={{ padding: "8px", fontSize: 13, fontWeight: 900, color: T.text, borderBottom: `1px solid ${T.border}` }}>TOTAL</td>
                      : c.cle === "A" ? <td key="A" style={{ borderBottom: `1px solid ${T.border}` }} />
                        : <Case key={c.cle} T={T} col={c.cle} v={situation.total.cellules[c.cle]} fort />))}
                  </tr>
                  <tr>
                    <td colSpan={16} style={{ padding: "8px", fontSize: 13, fontWeight: 900, textAlign: "right", color: T.text }}>TOTAL À PROVISIONNER</td>
                    <Case T={T} col="Q" v={situation.totalAProvisionner} fort />
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ marginTop: 14, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 14px" }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: T.text }}>Litiges / protocole en cours</div>
            {situation.litiges.groupes.length === 0 ? (
              <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>Aucun chantier marqué en litige : le marquage arrive avec l'enregistrement des situations. Ce bloc n'est pas compté dans le total à provisionner.</div>
            ) : (
              <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>{situation.litiges.groupes.flatMap((g) => g.lignes).map((l) => l.libelle).join(", ")}</div>
            )}
          </div>

          <ListeDevis T={T} id="liste-devis_non_rattaches" titre="Devis signés non rattachés à un chantier de l'application" lignes={preparation.nonRattaches}
            aide="Devis acceptés dans ProGBat que l'application ne sait pas rattacher sans ambiguïté (ni facture, ni chantier ou affaire ProGBat lié à un chantier). Ils ne sont pas dans le tableau. Survolez une ligne pour le détail." />
          <ListeDevis T={T} id="liste-devis_hors_tableau" titre="Devis signés rattachés à un chantier hors du tableau" lignes={preparation.horsTableau} colonneChantier
            aide="Devis acceptés rattachés à un chantier terminé, à l'étude ou archivé : ils ne sont pas dans le tableau des chantiers en cours." />
        </>
      )}
    </div>
  );
}
