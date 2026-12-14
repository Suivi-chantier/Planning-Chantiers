// src/Renovation/OngletAnalyseFinancierePrr.jsx — onglet « Analyse financière »
// des États financiers : reprise du classeur « Analyse financière PRR »
// (demande de Matthieu du 14/12/2026). Le cœur est le « Besoin PRR » : le
// chiffre d'affaires à produire par mois, semaine, jour, heure et année.
//
// Tous les chiffres viennent de calculerBesoinPrr (besoinPrr.mjs), seule
// source. Les hypothèses sont modifiables ici et enregistrées dans
// planning_config, clé `besoin_prr` (bloc séparé des autres onglets).
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { RADIUS } from "../constants";
import { Icon, InputNombre } from "../ui";
import { Save, RotateCcw, Plus, Trash2, Info, AlertTriangle, Target, TrendingUp, Clock, Euro } from "lucide-react";
import { calculerBesoinPrr, normaliserHypotheses, HYPOTHESES_CLASSEUR, POINTS_A_CONFIRMER } from "./besoinPrr.js";

const CLE = "besoin_prr";

const fmtE = (n, dec = 0) => (n === null || n === undefined || !Number.isFinite(n))
  ? "—"
  : new Intl.NumberFormat("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n) + " €";
const fmtN = (n, dec = 2) => (n === null || n === undefined || !Number.isFinite(n))
  ? "—"
  : new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: dec }).format(n);
const fmtPct = (n, dec = 1) => (n === null || n === undefined || !Number.isFinite(n))
  ? "—"
  : new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: dec }).format(n * 100) + " %";

const COLONNES = [
  { id: "mois", label: "Mois" },
  { id: "semaine", label: "Semaine" },
  { id: "jour", label: "Jour" },
  { id: "heure", label: "Heure (équipe)" },
  { id: "annee", label: "Année" },
];

const nouvelId = (p) => `${p}_${Math.random().toString(36).slice(2, 9)}`;

export default function OngletAnalyseFinancierePrr({ T, acc }) {
  const [hyp, setHyp] = useState(() => normaliserHypotheses(null));
  const [etat, setEtat] = useState({ chargement: true, erreur: null, enregistreLe: null });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let actif = true;
    supabase.from("planning_config").select("value, updated_at").eq("key", CLE).maybeSingle()
      .then(({ data, error }) => {
        if (!actif) return;
        if (error) { setEtat({ chargement: false, erreur: error.message, enregistreLe: null }); return; }
        if (data?.value) setHyp(normaliserHypotheses(data.value));
        setEtat({ chargement: false, erreur: null, enregistreLe: data?.updated_at || null });
      });
    return () => { actif = false; };
  }, []);

  const r = useMemo(() => calculerBesoinPrr(hyp), [hyp]);

  const maj = (fn) => { setHyp((h) => fn(JSON.parse(JSON.stringify(h)))); setDirty(true); };
  const setParam = (k, v) => maj((h) => { h.parametres[k] = v; return h; });
  const setLigne = (liste, id, k, v) => maj((h) => { const l = h[liste].find((x) => x.id === id); if (l) l[k] = v; return h; });
  const ajouter = (liste, ligne) => maj((h) => { h[liste].push(ligne); return h; });
  const retirer = (liste, id) => maj((h) => { h[liste] = h[liste].filter((x) => x.id !== id); return h; });

  const enregistrer = async () => {
    setSaving(true);
    const value = { ...hyp, source: "enregistre" };
    const maintenant = new Date().toISOString();
    const { error } = await supabase.from("planning_config")
      .upsert({ key: CLE, value, updated_at: maintenant }, { onConflict: "key" });
    setSaving(false);
    if (error) { alert("Erreur lors de l'enregistrement : " + error.message); return; }
    setHyp(value);
    setDirty(false);
    setEtat((e) => ({ ...e, enregistreLe: maintenant }));
  };

  const revenirClasseur = () => {
    if (!window.confirm("Remettre toutes les hypothèses aux valeurs du classeur Excel ? (rien n'est enregistré tant que vous ne cliquez pas sur Enregistrer)")) return;
    setHyp({ ...JSON.parse(JSON.stringify(HYPOTHESES_CLASSEUR)) });
    setDirty(true);
  };

  // ── Styles ──
  const card = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: 18, marginBottom: 16 };
  const h2 = { fontSize: 15, fontWeight: 800, color: T.text, margin: "0 0 4px" };
  const sous = { fontSize: 12, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.45 };
  const th = { textAlign: "right", padding: "8px 10px", fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap" };
  const thG = { ...th, textAlign: "left" };
  const td = { textAlign: "right", padding: "8px 10px", fontSize: 13, color: T.text, borderBottom: `1px solid ${T.border}`, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };
  const tdG = { ...td, textAlign: "left", whiteSpace: "normal" };
  const input = { width: 90, padding: "5px 8px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 13, textAlign: "right" };
  const inputTxt = { ...input, width: "100%", minWidth: 140, textAlign: "left" };
  const btn = (primaire) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: RADIUS?.pill || 999, border: primaire ? "none" : `1px solid ${T.border}`, background: primaire ? acc.accent : T.card || T.surface, color: primaire ? (acc.onAccent || "#111") : T.text, fontWeight: 700, fontSize: 13, cursor: "pointer" });
  const btnIcone = { background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", padding: 4 };
  const scroll = { overflowX: "auto" };

  const LigneDecl = ({ label, d, fort, dec = 0 }) => (
    <tr>
      <td style={{ ...tdG, fontWeight: fort ? 800 : 500 }}>{label}</td>
      {COLONNES.map((c) => <td key={c.id} style={{ ...td, fontWeight: fort ? 800 : 500, color: fort ? acc.accent : T.text }}>{fmtE(d?.[c.id], c.id === "heure" ? 2 : dec)}</td>)}
    </tr>
  );
  const TeteDecl = () => (
    <thead><tr><th style={thG}></th>{COLONNES.map((c) => <th key={c.id} style={th}>{c.label}</th>)}</tr></thead>
  );

  const Kpi = ({ icon, label, value, detail, couleur }) => (
    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: "14px 16px", flex: "1 1 180px", minWidth: 170 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: T.textSub }}>
        <Icon as={icon} size={14} /> {label}
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color: couleur || T.text, marginTop: 6 }}>{value}</div>
      {detail && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>{detail}</div>}
    </div>
  );

  const p = hyp.parametres;
  const u = r.unites;
  const champPct = (k) => <InputNombre style={input} valeur={Math.round(num100(p[k]) * 100) / 100} onValeur={(v) => setParam(k, (v ?? 0) / 100)} />;
  const champNb = (k) => <InputNombre style={input} valeur={p[k]} onValeur={(v) => setParam(k, v ?? 0)} />;

  if (etat.chargement) return <div style={{ ...card, color: T.textMuted }}>Chargement de l'analyse financière…</div>;

  const ecart = r.objectifs.ecartObjectif;

  return (
    <div data-analyse-financiere-prr>
      {/* ─── Bandeau source + actions ─── */}
      <div style={{ ...card, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ minWidth: 240, flex: "1 1 320px" }}>
          <div style={h2}>Besoin PRR — chiffre d'affaires à produire</div>
          <div style={{ ...sous, margin: 0 }}>
            Modèle prévisionnel repris du classeur « Analyse financière PRR » : il part des hypothèses ci-dessous
            (salaires, frais, productivité, majoration), pas des dépenses réellement enregistrées dans l'application.
            {" "}
            {etat.erreur
              ? <b style={{ color: "#dc2626" }}>Lecture des hypothèses enregistrées impossible ({etat.erreur}) : valeurs du classeur affichées.</b>
              : hyp.source === "enregistre" && etat.enregistreLe
                ? <>Hypothèses enregistrées le {new Date(etat.enregistreLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}.</>
                : <b>Valeurs du classeur Excel, pas encore enregistrées dans l'application.</b>}
            {dirty && <b style={{ color: "#d97706" }}> Modifications non enregistrées.</b>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={btn(false)} onClick={revenirClasseur}><Icon as={RotateCcw} size={14} /> Valeurs du classeur</button>
          <button type="button" style={{ ...btn(true), opacity: saving || !dirty ? 0.5 : 1 }} disabled={saving || !dirty} onClick={enregistrer}>
            <Icon as={Save} size={14} /> {saving ? "Enregistrement…" : "Enregistrer les hypothèses"}
          </button>
        </div>
      </div>

      {/* ─── Indicateurs clés ─── */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <Kpi icon={Euro} label="CA à produire / mois" value={fmtE(r.ca.caAvecMateriaux.mois)} detail="Matériaux refacturés inclus" couleur={acc.accent} />
        <Kpi icon={Euro} label="CA à produire / jour" value={fmtE(r.ca.caAvecMateriaux.jour)} detail={`${fmtN(u.joursParMois, 2)} jours travaillés par mois`} />
        <Kpi icon={Clock} label="Prix de vente cible" value={fmtE(r.prixVenteHoraire, 2) + "/h"} detail="Par heure productive d'un collaborateur, hors matériaux" />
        <Kpi icon={AlertTriangle} label="Seuil de rentabilité" value={fmtE(r.seuilHoraire, 2) + "/h"} detail="En dessous, chaque heure vendue fait perdre de l'argent" couleur="#dc2626" />
        <Kpi icon={Target} label="Écart à l'objectif" value={ecart === null ? "—" : (ecart >= 0 ? "+" : "") + fmtPct(ecart)} detail={`Objectif ${fmtE(r.objectifs.objectifCa)} / mois`} couleur={ecart === null ? T.text : ecart >= 0 ? "#16a34a" : "#d97706"} />
      </div>

      {/* ─── CA à produire ─── */}
      <div style={card}>
        <div style={h2}>Chiffre d'affaires à produire</div>
        <p style={sous}>
          Majoration de {fmtPct(p.majoration, 0)} sur le coût complet hors matériaux (soit {fmtPct(r.objectifs.tauxMargeSurCa)} de marge sur le CA
          main-d'œuvre ; objectif de marge brute : {fmtPct(r.objectifs.objectifMarge, 0)}) et {fmtPct(p.margeMateriaux, 0)} sur les matériaux.
          La colonne « Heure (équipe) » correspond à une heure de production de toute l'équipe ({u.nbProductifs} productifs ensemble).
        </p>
        <div style={scroll}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <TeteDecl />
            <tbody>
              <LigneDecl label="CA main-d'œuvre" d={r.ca.caMainOeuvre} />
              <LigneDecl label="dont marge hors matériaux" d={r.ca.margeHorsMateriaux} />
              <LigneDecl label="Marge sur matériaux (moyenne)" d={r.ca.margeMateriaux} />
              <LigneDecl label="Total CA (hors refacturation des matériaux)" d={r.ca.caHorsRefacturation} />
              <LigneDecl label="Total CA avec matériaux refacturés" d={r.ca.caAvecMateriaux} fort />
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Par collaborateur productif ─── */}
      <div style={card}>
        <div style={h2}>Par collaborateur productif</div>
        <p style={sous}>Ce que chacun des {u.nbProductifs} productifs doit générer. La colonne « Heure » est ici l'heure productive d'un seul collaborateur.</p>
        <div style={scroll}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={thG}></th>{COLONNES.map((c) => <th key={c.id} style={th}>{c.id === "heure" ? "Heure" : c.label}</th>)}</tr></thead>
            <tbody>
              <LigneDecl label="Prix de vente main-d'œuvre" d={r.parCollaborateur.prixVente} fort />
              <LigneDecl label="dont marge" d={r.parCollaborateur.marge} />
              <LigneDecl label="Marge sur matériaux" d={r.parCollaborateur.margeMateriaux} />
              <LigneDecl label="CA hors refacturation des matériaux" d={r.parCollaborateur.caHorsRefacturation} />
              <LigneDecl label="CA avec matériaux refacturés" d={r.parCollaborateur.caAvecMateriaux} />
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 14 }}>
          <Kpi icon={TrendingUp} label="Une équipe de 2" value={fmtE(r.equipes.caEquipe2) + " / mois"} detail={`${fmtN(r.equipes.heuresEquipe2, 1)} h productives par mois, matériaux inclus`} />
          <Kpi icon={TrendingUp} label="Trois équipes de 2" value={fmtE(r.equipes.ca3Equipes) + " / mois"} detail={`${fmtN(r.equipes.heures3Equipes, 1)} h productives par mois, matériaux inclus`} />
        </div>
      </div>

      {/* ─── Charges ─── */}
      <div style={card}>
        <div style={h2}>Charges à couvrir</div>
        <p style={sous}>Masse salariale chargée + frais généraux + carburant + matériaux, d'après les hypothèses ci-dessous.</p>
        <div style={scroll}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <TeteDecl />
            <tbody>
              <LigneDecl label="Frais variables (salaires, carburant, matériaux)" d={r.charges.fraisVariables} />
              <LigneDecl label="Frais généraux" d={r.charges.fraisGeneraux} />
              <LigneDecl label="Total frais" d={r.charges.totalFrais} fort />
              <LigneDecl label="Total hors collaborateurs" d={r.charges.horsCollaborateurs} />
              <LigneDecl label="Total sans matériaux" d={r.charges.totalSansMateriaux} />
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Hypothèses : paramètres ─── */}
      <div style={card}>
        <div style={h2}>Hypothèses — paramètres du modèle</div>
        <p style={sous}>Modifiez une valeur : tous les tableaux se recalculent immédiatement. Pensez à enregistrer.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "10px 24px" }}>
          {[
            ["Coefficient de charges (brut → coût employeur)", champNb("coefCharges"), "×"],
            ["Heures hebdomadaires contractuelles", champNb("heuresHebdo"), "h/sem"],
            ["Heures payées par mois et par salarié", champNb("heuresPayeesMois"), "h"],
            ["Part des heures normales (le reste en heures supp)", champPct("partHeuresNormales"), "%"],
            ["Taux d'heures productives", champPct("tauxProductivite"), "%"],
            ["Productivité de référence (calage du tarif)", champPct("productiviteReference"), "%"],
            ["Majoration sur coût complet (hors matériaux)", champPct("majoration"), "%"],
            ["Marge sur matériaux", champPct("margeMateriaux"), "%"],
            ["Mois comptés dans l'année", champNb("moisParAn"), "mois"],
            ["Objectif de CA mensuel", champNb("objectifCaMensuel"), "€"],
            ["Objectif de marge brute", champPct("objectifMargeBrute"), "%"],
            ["Masse salariale du relevé des dépenses (contrôle)", champNb("masseSalarialeReleve"), "€/mois"],
          ].map(([l, c, unite]) => (
            <label key={l} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13, color: T.text }}>
              <span>{l}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>{c}<span style={{ color: T.textMuted, fontSize: 12, width: 40 }}>{unite}</span></span>
            </label>
          ))}
        </div>
        <div style={{ marginTop: 12, fontSize: 12, color: T.textMuted }}>
          Calculé : {fmtN(u.joursParMois, 2)} jours travaillés / mois · {fmtN(u.semainesParMois, 2)} semaines / mois ·
          {" "}{fmtN(u.heuresProductivesSalarie, 2)} h productives / salarié / mois · {fmtN(u.heuresProductivesTotales, 1)} h productives au total.
        </div>
      </div>

      {/* ─── Hypothèses : masse salariale ─── */}
      <div style={card}>
        <div style={h2}>Hypothèses — masse salariale</div>
        <p style={sous}>
          « Taux » : taux horaire normal et heures supp, multipliés par le coefficient de charges. « Coût horaire » : coût chargé saisi directement.
          « Mensuel » : coût mensuel chargé saisi directement. Seuls les productifs comptent dans les heures vendues.
        </p>
        <div style={scroll}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={thG}>Nom</th><th style={thG}>Productif</th><th style={thG}>Calcul</th>
              <th style={th}>Taux normal</th><th style={th}>Taux supp</th><th style={th}>Coût horaire / mensuel</th>
              <th style={th}>Coût horaire chargé</th><th style={th}>Coût mensuel chargé</th><th style={th}></th>
            </tr></thead>
            <tbody>
              {r.masse.salaries.map((s) => (
                <tr key={s.id}>
                  <td style={tdG}><input style={inputTxt} value={s.nom} onChange={(e) => setLigne("salaries", s.id, "nom", e.target.value)} /></td>
                  <td style={tdG}><input type="checkbox" checked={!!s.productif} onChange={(e) => setLigne("salaries", s.id, "productif", e.target.checked)} /></td>
                  <td style={tdG}>
                    <select style={{ ...input, width: 120, textAlign: "left" }} value={s.mode} onChange={(e) => setLigne("salaries", s.id, "mode", e.target.value)}>
                      <option value="taux">Taux</option><option value="horaire">Coût horaire</option><option value="mensuel">Mensuel</option>
                    </select>
                  </td>
                  <td style={td}>{s.mode === "taux" ? <InputNombre style={input} valeur={s.tauxNormal} onValeur={(v) => setLigne("salaries", s.id, "tauxNormal", v ?? 0)} /> : "—"}</td>
                  <td style={td}>{s.mode === "taux" ? <InputNombre style={input} valeur={s.tauxSupp} onValeur={(v) => setLigne("salaries", s.id, "tauxSupp", v ?? 0)} /> : "—"}</td>
                  <td style={td}>
                    {s.mode === "horaire" && <InputNombre style={input} valeur={Math.round((s.coutHoraire || 0) * 100) / 100} onValeur={(v) => setLigne("salaries", s.id, "coutHoraire", v ?? 0)} />}
                    {s.mode === "mensuel" && <InputNombre style={input} valeur={s.coutMensuel} onValeur={(v) => setLigne("salaries", s.id, "coutMensuel", v ?? 0)} />}
                    {s.mode === "taux" && "—"}
                  </td>
                  <td style={td}>{fmtE(s.horaireCharge, 2)}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{fmtE(s.mensuel)}</td>
                  <td style={td}><button type="button" style={btnIcone} title="Retirer" onClick={() => retirer("salaries", s.id)}><Icon as={Trash2} size={14} /></button></td>
                </tr>
              ))}
              <tr><td style={{ ...tdG, fontWeight: 700 }} colSpan={7}>Équipe productive ({u.nbProductifs})</td><td style={{ ...td, fontWeight: 700 }}>{fmtE(r.masse.masseProd)}</td><td style={td}></td></tr>
              <tr><td style={{ ...tdG, fontWeight: 700 }} colSpan={7}>Équipe non productive ({u.nbImproductifs})</td><td style={{ ...td, fontWeight: 700 }}>{fmtE(r.masse.masseNonProd)}</td><td style={td}></td></tr>
              <tr><td style={{ ...tdG, fontWeight: 800 }} colSpan={7}>Total masse salariale</td><td style={{ ...td, fontWeight: 800, color: acc.accent }}>{fmtE(r.masse.masseSalariale)}</td><td style={td}></td></tr>
            </tbody>
          </table>
        </div>
        <button type="button" style={{ ...btn(false), marginTop: 10 }} onClick={() => ajouter("salaries", { id: nouvelId("sal"), nom: "Nouveau", productif: true, mode: "taux", tauxNormal: 0, tauxSupp: 0 })}>
          <Icon as={Plus} size={14} /> Ajouter un salarié
        </button>
      </div>

      {/* ─── Hypothèses : dépenses ─── */}
      <div style={card}>
        <div style={h2}>Hypothèses — dépenses mensuelles (HT)</div>
        <p style={sous}>
          Les lignes « à chiffrer » sont à 0 € tant qu'elles ne sont pas renseignées : le seuil de rentabilité est donc un plancher.
          La TVA n'est pas un coût (prix HT) ; la sous-traitance se refacture par chantier.
        </p>
        <div style={scroll}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={thG}>Poste</th><th style={thG}>Catégorie</th><th style={th}>Montant / mois</th><th style={th}></th></tr></thead>
            <tbody>
              {hyp.depenses.map((d) => (
                <tr key={d.id} style={d.aChiffrer && !Number(d.montant) ? { background: "rgba(250, 204, 21, 0.10)" } : undefined}>
                  <td style={tdG}><input style={inputTxt} value={d.libelle} onChange={(e) => setLigne("depenses", d.id, "libelle", e.target.value)} />
                    {d.aChiffrer && !Number(d.montant) && <span style={{ fontSize: 11, color: "#b45309", fontWeight: 700 }}>À chiffrer</span>}</td>
                  <td style={tdG}>
                    <select style={{ ...input, width: 170, textAlign: "left" }} value={d.categorie} onChange={(e) => setLigne("depenses", d.id, "categorie", e.target.value)}>
                      <option value="frais_generaux">Frais généraux</option><option value="variable">Variable (hors matériaux)</option><option value="materiaux">Matériaux</option>
                    </select>
                  </td>
                  <td style={td}><InputNombre style={input} valeur={d.montant} onValeur={(v) => setLigne("depenses", d.id, "montant", v ?? 0)} /></td>
                  <td style={td}><button type="button" style={btnIcone} title="Retirer" onClick={() => retirer("depenses", d.id)}><Icon as={Trash2} size={14} /></button></td>
                </tr>
              ))}
              <tr><td style={{ ...tdG, fontWeight: 700 }} colSpan={2}>Frais généraux</td><td style={{ ...td, fontWeight: 700 }}>{fmtE(r.depenses.fraisGeneraux, 2)}</td><td style={td}></td></tr>
              <tr><td style={{ ...tdG, fontWeight: 700 }} colSpan={2}>Variables hors matériaux</td><td style={{ ...td, fontWeight: 700 }}>{fmtE(r.depenses.variablesHorsMateriaux, 2)}</td><td style={td}></td></tr>
              <tr><td style={{ ...tdG, fontWeight: 700 }} colSpan={2}>Matériaux</td><td style={{ ...td, fontWeight: 700 }}>{fmtE(r.depenses.materiaux, 2)}</td><td style={td}></td></tr>
            </tbody>
          </table>
        </div>
        <button type="button" style={{ ...btn(false), marginTop: 10 }} onClick={() => ajouter("depenses", { id: nouvelId("dep"), libelle: "Nouveau poste", montant: 0, categorie: "frais_generaux" })}>
          <Icon as={Plus} size={14} /> Ajouter un poste
        </button>
      </div>

      {/* ─── Chantiers types ─── */}
      <div style={card}>
        <div style={h2}>Contrôle des chantiers types</div>
        <p style={sous}>
          Chaque chantier passé est comparé au seuil de rentabilité ({fmtE(r.seuilHoraire, 2)}/h) et au prix cible ({fmtE(r.prixVenteHoraire, 2)}/h),
          après déduction de la sous-traitance et des matériaux. Tant que les matériaux sont à 0 €, les écarts sont surévalués.
        </p>
        <div style={scroll}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={thG}>Chantier</th><th style={th}>Prix HT</th><th style={th}>Heures MO</th><th style={th}>Sous-traitance</th><th style={th}>Matériaux</th>
              <th style={th}>Prix net / h</th><th style={th}>Marge vs seuil</th><th style={th}>Écart vs prix cible</th><th style={thG}>Observation</th><th style={th}></th>
            </tr></thead>
            <tbody>
              {r.chantiersTypes.map((c) => (
                <tr key={c.id}>
                  <td style={tdG}><input style={inputTxt} value={c.nom} onChange={(e) => setLigne("chantiersTypes", c.id, "nom", e.target.value)} /></td>
                  {["prixHt", "heures", "sousTraitance", "materiaux"].map((k) => (
                    <td key={k} style={td}><InputNombre style={{ ...input, width: 80, background: k === "materiaux" && !Number(c[k]) ? "rgba(250, 204, 21, 0.15)" : input.background }} valeur={c[k]} onValeur={(v) => setLigne("chantiersTypes", c.id, k, v ?? 0)} /></td>
                  ))}
                  <td style={td}>{fmtE(c.prixNetHeure, 2)}</td>
                  <td style={{ ...td, color: c.margeVsSeuil < 0 ? "#dc2626" : T.text }}>{fmtE(c.margeVsSeuil)}</td>
                  <td style={{ ...td, fontWeight: 700, color: c.ecartVsCible < 0 ? "#dc2626" : "#16a34a" }}>{fmtE(c.ecartVsCible)}</td>
                  <td style={tdG}><input style={inputTxt} value={c.observation || ""} onChange={(e) => setLigne("chantiersTypes", c.id, "observation", e.target.value)} /></td>
                  <td style={td}><button type="button" style={btnIcone} title="Retirer" onClick={() => retirer("chantiersTypes", c.id)}><Icon as={Trash2} size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" style={{ ...btn(false), marginTop: 10 }} onClick={() => ajouter("chantiersTypes", { id: nouvelId("ch"), nom: "Nouveau chantier", prixHt: 0, heures: 0, sousTraitance: 0, materiaux: 0, observation: "" })}>
          <Icon as={Plus} size={14} /> Ajouter un chantier
        </button>
      </div>

      {/* ─── Réconciliation + points à confirmer ─── */}
      <div style={card}>
        <div style={h2}>Masse salariale : modèle ou relevé ?</div>
        <p style={sous}>
          La masse salariale calculée ci-dessus ({fmtE(r.reconciliation.modele)} / mois) dépasse la ligne « collaborateur » du relevé des dépenses
          ({fmtE(r.reconciliation.releve)} / mois) de {fmtE(r.reconciliation.ecart)} ({fmtPct(r.reconciliation.ecartPct, 0)}).
          Si le relevé était la bonne base, le seuil de rentabilité tomberait à <b>{fmtE(r.reconciliation.seuilSiReleve, 2)}/h</b> au lieu de {fmtE(r.seuilHoraire, 2)}/h.
        </p>
        <div style={{ ...h2, fontSize: 14, marginTop: 10, display: "flex", alignItems: "center", gap: 6 }}><Icon as={Info} size={14} /> Points à confirmer (repris du classeur)</div>
        <ol style={{ margin: "6px 0 0 18px", padding: 0, fontSize: 13, color: T.text, lineHeight: 1.6 }}>
          {POINTS_A_CONFIRMER.map((pt) => <li key={pt}>{pt}</li>)}
        </ol>
      </div>
    </div>
  );
}

function num100(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n * 100 : 0;
}
