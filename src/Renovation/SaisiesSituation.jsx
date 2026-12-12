// ─────────────────────────────────────────────────────────────────────────────
// SaisiesSituation — fenêtres et panneaux de saisie du tableau d'avancement
// (tâche 3c ; docs/projets/tableau-avancement-situations.md) :
//   - ModaleForcage : forcer une case (valeur + motif obligatoire), retirer
//     le forçage ;
//   - PanneauLignesManuelles : lignes saisies à la main (chantiers hors
//     application), ajout / modification / suppression ;
//   - PanneauLitiges : marquer un chantier « en litige » à partir d'une date,
//     lever le litige ;
//   - ListeChantiersFinis : la liste « Chantiers finis » de la situation.
// Aucun calcul ni aucune écriture ici : conversions et contrôles dans
// situationAvancementSaisies.mjs, écritures dans
// situationAvancementSaisiesEcriture.js (appelées par l'écran parent).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { RADIUS } from "../constants";
import {
  COLONNES_LIGNE_MANUELLE, NATURE_COLONNE, champsLigneManuelle, formulaireLigneManuelle, valeurPourSaisie, caseEnTexte,
  GROUPE_MANUEL_PAR_DEFAUT,
} from "./situationAvancementSaisies.js";
import { ETAT_VALEUR } from "./situationAvancement.js";

export const VIOLET_FORCEE = "#7030a0";
const dateFr = (iso) => { if (!iso) return ""; const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const UNITE = { pct: "%", eur: "€", h: "h", ratio: "", texte: "" };

const champ = (T) => ({ background: T.bg, color: T.text, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "7px 9px", fontFamily: "inherit", fontSize: 13, width: "100%", boxSizing: "border-box" });
const btn = (T, couleur, plein = true) => ({ padding: "7px 13px", borderRadius: RADIUS.md, border: `1px solid ${couleur}`, background: plein ? couleur : T.bg, color: plein ? "#fff" : couleur, fontFamily: "inherit", fontSize: 13, fontWeight: 800, cursor: "pointer" });
const carte = (T) => ({ marginTop: 14, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 14px" });

function Fond({ children, onFermer }) {
  return (
    <div role="dialog" aria-modal="true" onClick={onFermer} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

/**
 * Forcer une case.
 * cible : { ligne, colonne, intitule, forcage (ligne de la table, ou null) }
 */
export function ModaleForcage({ T, cible, onFermer, onForcer, onRetirer }) {
  const { ligne, colonne, intitule, forcage } = cible;
  const nature = NATURE_COLONNE[colonne];
  const calculee = forcage ? (ligne.forcees || []).find((f) => f.colonne === colonne)?.valeurCalculee : ligne.cellules[colonne];
  const [saisie, setSaisie] = useState(forcage ? valeurPourSaisie(colonne, nature === "texte" ? forcage.valeur_texte : forcage.valeur) : "");
  const [motif, setMotif] = useState(forcage?.motif || "");
  const [etat, setEtat] = useState({ enCours: false, erreur: null });
  const agir = async (fn) => {
    setEtat({ enCours: true, erreur: null });
    try { await fn(); onFermer(); } catch (e) { setEtat({ enCours: false, erreur: e?.message || String(e) }); }
  };
  const motifVide = !motif.trim();
  return (
    <Fond onFermer={onFermer}>
      <div style={{ background: T.surface, color: T.text, borderRadius: 14, padding: 18, width: 460, maxWidth: "92vw", boxShadow: "0 20px 50px rgba(0,0,0,0.25)" }}>
        <div style={{ fontSize: 15, fontWeight: 900 }}>Forcer la valeur — colonne {colonne}</div>
        <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 4 }}>{ligne.libelle} · {intitule}</div>
        <div style={{ fontSize: 12.5, marginTop: 10 }}>Valeur calculée par l'application : <b>{caseEnTexte(colonne, calculee)}</b></div>
        <div style={{ fontSize: 12, color: T.textSub, marginTop: 6 }}>
          Corriger la source (phasage, journal d'avancement, facture) reste la voie normale ; forcer est l'exception. La case sera marquée « forcée », le motif visible au survol et dans l'export Excel ; les colonnes calculées qui en dépendent suivent la valeur forcée.
        </div>
        <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, marginTop: 12 }}>
          Valeur forcée {UNITE[nature] ? `(en ${UNITE[nature]})` : ""}
          <input autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder={nature === "pct" ? "ex. 80" : nature === "eur" ? "ex. 12 500,00" : ""} style={{ ...champ(T), marginTop: 4 }} />
        </label>
        <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, marginTop: 10 }}>
          Motif (obligatoire)
          <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={3} placeholder="ex. relevé sur place le 28/11 avec le conducteur" style={{ ...champ(T), marginTop: 4, resize: "vertical" }} />
        </label>
        {etat.erreur && <div style={{ color: "#e5484d", fontSize: 12.5, marginTop: 8 }}>{etat.erreur}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          <button type="button" disabled={etat.enCours || motifVide || !saisie.trim()} onClick={() => agir(() => onForcer({ saisie, motif }))}
            title={motifVide ? "Le motif est obligatoire." : ""} style={{ ...btn(T, VIOLET_FORCEE), opacity: etat.enCours || motifVide || !saisie.trim() ? 0.5 : 1 }}>
            {etat.enCours ? "Enregistrement…" : forcage ? "Modifier la valeur forcée" : "Forcer la valeur"}
          </button>
          {forcage && <button type="button" disabled={etat.enCours} onClick={() => agir(() => onRetirer(forcage))} style={btn(T, "#e5484d", false)}>Retirer le forçage (revenir au calcul)</button>}
          <button type="button" onClick={onFermer} style={{ ...btn(T, T.textSub, false), marginLeft: "auto" }}>Annuler</button>
        </div>
      </div>
    </Fond>
  );
}

// ── Lignes saisies à la main ────────────────────────────────────────────────
const INTITULES_COURTS = {
  A: "Devis", B: "Nom du chantier", C: "Montant HT", D: "Avancement précédent", E: "Avancement à la date", F: "Total HT selon avancement",
  H: "% avancement de la période", I: "Total HT de la période", K: "Heures réelles", L: "Heures prévues", M: "Heures prévues avant modif.",
  N: "Ratio des heures", O: "% facturé", P: "% à provisionner", Q: "CA HT à provisionner", R: "% acompte facturé",
};
const formVide = () => ({ ...Object.fromEntries(COLONNES_LIGNE_MANUELLE.map((c) => [c, ""])), litige: false, operation_id: "", groupe_libelle: "", commentaire: "" });

function FormulaireLigneManuelle({ T, acc, initial, operations, onEnregistrer, onAnnuler }) {
  const [f, setF] = useState(initial || formVide());
  const [etat, setEtat] = useState({ enCours: false, erreurs: [] });
  const maj = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const enregistrer = async () => {
    const p = champsLigneManuelle(f);
    if (!p.ok) { setEtat({ enCours: false, erreurs: p.erreurs }); return; }
    setEtat({ enCours: true, erreurs: [] });
    try { await onEnregistrer(p.champs); } catch (e) { setEtat({ enCours: false, erreurs: [e?.message || String(e)] }); }
  };
  return (
    <div style={{ border: `1px solid ${acc.accent}55`, borderRadius: 10, padding: 12, marginTop: 10, background: `${acc.accent}08` }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 8 }}>
        {COLONNES_LIGNE_MANUELLE.map((c) => (
          <label key={c} style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>
            {c} — {INTITULES_COURTS[c]}{UNITE[NATURE_COLONNE[c]] ? ` (${UNITE[NATURE_COLONNE[c]]})` : ""}{c === "B" ? " *" : ""}
            <input value={f[c]} onChange={(e) => maj(c, e.target.value)} placeholder={["F", "H", "I", "N", "P", "Q"].includes(c) ? "vide = calculé" : "vide = inconnu"} style={{ ...champ(T), marginTop: 3 }} />
          </label>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8, marginTop: 10 }}>
        <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>
          Bloc
          <select value={f.litige ? "litige" : "en_cours"} onChange={(e) => maj("litige", e.target.value === "litige")} style={{ ...champ(T), marginTop: 3 }}>
            <option value="en_cours">Chantiers en cours (compté dans le TOTAL)</option>
            <option value="litige">Litiges / protocole en cours (hors total à provisionner)</option>
          </select>
        </label>
        <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>
          Opération
          <select value={f.operation_id} onChange={(e) => maj("operation_id", e.target.value)} style={{ ...champ(T), marginTop: 3 }}>
            <option value="">— aucune (groupe libre) —</option>
            {(operations || []).map((o) => <option key={o.id} value={String(o.id)}>{o.nom}</option>)}
          </select>
        </label>
        {!f.operation_id && (
          <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>
            Groupe (si pas d'opération)
            <input value={f.groupe_libelle} onChange={(e) => maj("groupe_libelle", e.target.value)} placeholder={GROUPE_MANUEL_PAR_DEFAUT} style={{ ...champ(T), marginTop: 3 }} />
          </label>
        )}
        <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>
          Commentaire
          <input value={f.commentaire} onChange={(e) => maj("commentaire", e.target.value)} style={{ ...champ(T), marginTop: 3 }} />
        </label>
      </div>
      {etat.erreurs.length > 0 && <div style={{ color: "#e5484d", fontSize: 12.5, marginTop: 8 }}>{etat.erreurs.join(" ; ")}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button type="button" disabled={etat.enCours} onClick={enregistrer} style={btn(T, acc.accent)}>{etat.enCours ? "Enregistrement…" : "Enregistrer la ligne"}</button>
        <button type="button" onClick={onAnnuler} style={btn(T, T.textSub, false)}>Annuler</button>
      </div>
    </div>
  );
}

/**
 * Lignes saisies à la main de la version en préparation.
 * modifiable : false sur une situation validée (raison affichée).
 */
export function PanneauLignesManuelles({ T, acc, lignes, operations, modifiable, raison, edition, setEdition, onAjouter, onModifier, onSupprimer, onReprendre, nbAReprendre }) {
  const [message, setMessage] = useState(null);
  const supprimer = async (l) => {
    if (!window.confirm(`Supprimer la ligne saisie à la main « ${l.col_b_nom_chantier} » de ce brouillon ?`)) return;
    try { await onSupprimer(l); setMessage(null); } catch (e) { setMessage(e?.message || String(e)); }
  };
  const reprendre = async () => {
    try { await onReprendre(); setMessage(null); } catch (e) { setMessage(e?.message || String(e)); }
  };
  return (
    <div id="panneau-lignes-manuelles" style={carte(T)}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: T.text }}>Lignes saisies à la main ({lignes.length})</div>
        {modifiable && edition !== "nouvelle" && <button type="button" onClick={() => setEdition("nouvelle")} style={btn(T, acc.accent, false)}>+ Ajouter une ligne</button>}
        {modifiable && nbAReprendre > 0 && lignes.length === 0 && (
          <button type="button" onClick={reprendre} style={btn(T, acc.accent, false)}>Reprendre les {nbAReprendre} ligne{nbAReprendre > 1 ? "s" : ""} de la situation précédente</button>
        )}
      </div>
      <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>
        Chantiers qui n'existent pas dans l'application (litige ancien, chantier jamais créé) : tous les champs sont saisis ; vide = inconnu, jamais 0 (les colonnes F, H, I, N, P, Q vides sont calculées). Badge « saisie manuelle » à l'écran et dans l'export.
        {!modifiable && raison ? ` ${raison}` : ""}
      </div>
      {message && <div style={{ color: "#e5484d", fontSize: 12.5, marginTop: 6 }}>{message}</div>}
      {lignes.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 8 }}>
          <tbody>
            {lignes.map((l) => (
              <React.Fragment key={l.id}>
                <tr>
                  <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, fontWeight: 700 }}>{l.col_b_nom_chantier}</td>
                  <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, color: T.textSub }}>{l.litige ? "Litiges" : "En cours"}{l.col_a_devis ? ` · ${l.col_a_devis}` : ""}</td>
                  <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, color: T.textSub }}>{l.auteur}</td>
                  <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                    {modifiable && <button type="button" onClick={() => setEdition(l.id)} style={{ ...btn(T, acc.accent, false), padding: "4px 9px", fontSize: 12 }}>Modifier</button>}
                    {modifiable && <button type="button" onClick={() => supprimer(l)} style={{ ...btn(T, "#e5484d", false), padding: "4px 9px", fontSize: 12, marginLeft: 6 }}>Supprimer</button>}
                  </td>
                </tr>
                {modifiable && edition === l.id && (
                  <tr><td colSpan={4}>
                    <FormulaireLigneManuelle T={T} acc={acc} operations={operations} initial={formulaireLigneManuelle(l)}
                      onEnregistrer={async (champs) => { await onModifier(l, champs); setEdition(null); }} onAnnuler={() => setEdition(null)} />
                  </td></tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}
      {modifiable && edition === "nouvelle" && (
        <FormulaireLigneManuelle T={T} acc={acc} operations={operations}
          onEnregistrer={async (champs) => { await onAjouter(champs); setEdition(null); }} onAnnuler={() => setEdition(null)} />
      )}
    </div>
  );
}

// ── Litiges ─────────────────────────────────────────────────────────────────
export function PanneauLitiges({ T, acc, litiges, erreur, chantiers, aujourdhui, onMarquer, onLever }) {
  const [form, setForm] = useState(null); // { chantierId, du, motif }
  const [levee, setLevee] = useState(null); // { id, au }
  const [etat, setEtat] = useState({ enCours: false, erreur: null });
  const nomDe = new Map((chantiers || []).map((c) => [String(c.id), c.nom]));
  const tries = [...(litiges || [])].sort((a, b) => (a.au == null ? 0 : 1) - (b.au == null ? 0 : 1) || String(b.du).localeCompare(String(a.du)));
  const agir = async (fn) => {
    setEtat({ enCours: true, erreur: null });
    try { await fn(); setForm(null); setLevee(null); setEtat({ enCours: false, erreur: null }); } catch (e) { setEtat({ enCours: false, erreur: e?.message || String(e) }); }
  };
  const candidats = (chantiers || []).filter((c) => !c.archive_le).sort((a, b) => String(a.nom).localeCompare(String(b.nom), "fr"));
  return (
    <div id="panneau-litiges" style={carte(T)}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: T.text }}>Chantiers en litige</div>
        {!form && <button type="button" onClick={() => setForm({ chantierId: "", du: aujourdhui, motif: "" })} style={btn(T, acc.accent, false)}>Marquer un chantier en litige</button>}
      </div>
      <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>
        À la date d'une situation, les lignes d'un chantier en litige passent dans le bloc « Litiges / protocole en cours », sous le TOTAL, hors total à provisionner. Cela change les brouillons ; une situation déjà validée ne bouge pas.
      </div>
      {erreur && <div style={{ color: "#e5484d", fontSize: 12.5, marginTop: 6 }}>Litiges illisibles : {erreur}. Le bloc litiges peut être incomplet.</div>}
      {etat.erreur && <div style={{ color: "#e5484d", fontSize: 12.5, marginTop: 6 }}>{etat.erreur}</div>}
      {form && (
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 3fr auto", gap: 8, alignItems: "end", marginTop: 8 }}>
          <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>Chantier
            <select value={form.chantierId} onChange={(e) => setForm({ ...form, chantierId: e.target.value })} style={{ ...champ(T), marginTop: 3 }}>
              <option value="">— choisir —</option>
              {candidats.map((c) => <option key={c.id} value={String(c.id)}>{c.nom}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>En litige depuis le
            <input type="date" value={form.du} onChange={(e) => setForm({ ...form, du: e.target.value })} style={{ ...champ(T), marginTop: 3 }} />
          </label>
          <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub }}>Motif (obligatoire)
            <input value={form.motif} onChange={(e) => setForm({ ...form, motif: e.target.value })} placeholder="ex. protocole d'accord en cours, tribunal" style={{ ...champ(T), marginTop: 3 }} />
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" disabled={etat.enCours || !form.chantierId || !form.motif.trim() || !form.du} onClick={() => agir(() => onMarquer(form))}
              style={{ ...btn(T, acc.accent), opacity: etat.enCours || !form.chantierId || !form.motif.trim() || !form.du ? 0.5 : 1 }}>Enregistrer</button>
            <button type="button" onClick={() => setForm(null)} style={btn(T, T.textSub, false)}>Annuler</button>
          </div>
        </div>
      )}
      {tries.length === 0 ? <div style={{ fontSize: 12, color: T.textSub, marginTop: 6 }}>Aucun chantier marqué en litige.</div> : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 8 }}>
          <tbody>
            {tries.map((l) => (
              <tr key={l.id}>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, fontWeight: 700 }}>{nomDe.get(String(l.chantier_id)) || `chantier ${l.chantier_id} (introuvable)`}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" }}>depuis le {dateFr(l.du)}{l.au ? `, levé le ${dateFr(l.au)}` : ", en cours"}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}` }}>{l.motif}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, color: T.textSub }}>{l.auteur}</td>
                <td style={{ padding: "5px 8px", borderBottom: `1px solid ${T.border}`, textAlign: "right", whiteSpace: "nowrap" }}>
                  {l.au == null && levee?.id !== l.id && <button type="button" onClick={() => setLevee({ id: l.id, au: aujourdhui })} style={{ ...btn(T, acc.accent, false), padding: "4px 9px", fontSize: 12 }}>Lever le litige</button>}
                  {levee?.id === l.id && (
                    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                      levé le <input type="date" value={levee.au} onChange={(e) => setLevee({ ...levee, au: e.target.value })} style={{ ...champ(T), width: 150 }} />
                      <button type="button" disabled={etat.enCours || !levee.au} onClick={() => agir(() => onLever(l, levee.au))} style={{ ...btn(T, acc.accent), padding: "4px 9px", fontSize: 12 }}>Confirmer</button>
                      <button type="button" onClick={() => setLevee(null)} style={{ ...btn(T, T.textSub, false), padding: "4px 9px", fontSize: 12 }}>Annuler</button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ── Chantiers finis ─────────────────────────────────────────────────────────
const fmtEur = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const connue = (c) => c && (c.etat === ETAT_VALEUR.CONNUE || c.etat === ETAT_VALEUR.PARTIELLE);

export function ListeChantiersFinis({ T, situation }) {
  const cf = situation?.chantiersFinis;
  const lignes = cf?.lignes || [];
  const orange = { fontStyle: "italic", color: "#f5a623" };
  const td = { padding: "5px 8px", borderBottom: `1px solid ${T.border}` };
  return (
    <details id="liste-chantiers-finis" style={carte(T)}>
      <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 900, color: T.text }}>Chantiers finis ({new Set(lignes.map((l) => l.chantierId)).size})</summary>
      <div style={{ fontSize: 12, color: T.textSub, margin: "6px 0" }}>
        Chantiers passés au statut « terminé ». Date de fin = date du passage en « terminé » inscrite au journal des statuts du chantier ; quand elle n'y est pas, la liste le dit (jamais de date inventée). Un chantier terminé pendant la période reste aussi dans le tableau de cette situation. Feuille « CHANTIERS FINIS » de l'export.
      </div>
      {!cf ? <div style={{ fontSize: 12, ...orange }}>Liste non construite pour ce tableau.</div>
        : lignes.length === 0 ? <div style={{ fontSize: 12, ...orange }}>{cf.motif || "Aucun chantier terminé à la date de la situation."}</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr>{["Devis", "Nom du chantier", "Montant HT", "Date de fin", "Remarque"].map((h) => (
              <th key={h} style={{ ...td, textAlign: h === "Montant HT" ? "right" : "left", fontSize: 10.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: T.textSub }}>{h}</th>))}</tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={`${l.chantierId}|${l.cle}`} title={l.cellules.B?.source || ""}>
                  <td style={{ ...td, ...(connue(l.cellules.A) ? {} : orange) }}>{connue(l.cellules.A) ? l.cellules.A.valeur : l.cellules.A?.motif}</td>
                  <td style={td}>{l.cellules.B?.valeur || l.libelle}</td>
                  <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap", ...(connue(l.cellules.C) ? {} : orange) }}>{connue(l.cellules.C) ? fmtEur(l.cellules.C.valeur) : l.cellules.C?.motif}</td>
                  <td style={{ ...td, whiteSpace: "nowrap", ...(l.dateFin ? {} : orange) }}>{l.dateFin ? dateFr(l.dateFin) : "date de fin inconnue"}</td>
                  <td style={{ ...td, color: T.textSub }}>{l.cellules.B?.motif || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </details>
  );
}
