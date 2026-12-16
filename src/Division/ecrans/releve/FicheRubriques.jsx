// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — saisie des fiches A–F du relevé technique (SectionForm et
// FieldInput de Profero Plan) : une rubrique à la fois, enregistrement
// progressif. Une valeur vide reste « inconnue » ; rien n'est supposé.
// Une seule commande par question (tâche 6) : la valeur (vide = « Inconnu »,
// en gris italique) et une case « à confirmer » à côté. Les trois états Connu /
// À confirmer / Inconnu restent atteignables et visibles (basculerAConfirmer).
// Les champs « bâtiment » vont dans la fiche du bâtiment, les autres dans la
// fiche du niveau (même découpage que l'original).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useMemo, useState } from "react";
import { SECTIONS } from "../../releve/releve.js";
import { afficherMetres } from "../saisieNiveau.js";
import { STATUT_LIBELLE, basculerAConfirmer, libelleOption, libelleValeurVide, lireNombre, saisirValeur, valeurChamp } from "./ecranReleve.js";
import RattachementNiveau from "./RattachementNiveau.jsx";

function Saisie({ f, d, onChange, s, T, desactive }) {
  const set = (v) => onChange(saisirValeur(d, v));
  const vide = libelleValeurVide(d.status);
  const estVide = d.value == null || (Array.isArray(d.value) && !d.value.length);
  const commun = { "aria-label": f.label, disabled: desactive,
    style: { ...s.input, padding: "6px 8px", fontSize: 13, ...(estVide ? { fontStyle: "italic", color: T.textMuted } : null) } };
  if (f.kind === "bool") {
    return (
      <select {...commun} value={d.value == null ? "" : String(d.value)} onChange={(e) => set(e.target.value === "" ? null : e.target.value === "true")}>
        <option value="">{vide}</option><option value="true">oui</option><option value="false">non</option>
      </select>);
  }
  if (f.kind === "enum") {
    return (
      <select {...commun} value={d.value ?? ""} onChange={(e) => set(e.target.value || null)}>
        <option value="">{vide}</option>{f.options.map((o) => <option key={o} value={o}>{libelleOption(o)}</option>)}
      </select>);
  }
  if (f.kind === "multi") {
    const cur = Array.isArray(d.value) ? d.value : [];
    return (
      <span style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>{!cur.length && <i style={{ fontSize: 12.5, color: T.textMuted }}>{vide}</i>}{f.options.map((o) => (
        <label key={o} style={{ fontSize: 12.5, display: "inline-flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" aria-label={`${f.label} ${o}`} disabled={desactive} checked={cur.includes(o)}
            onChange={(e) => { const n = e.target.checked ? [...cur, o] : cur.filter((x) => x !== o); set(n.length ? n : null); }}/> {o}
        </label>))}
      </span>);
  }
  if (f.kind === "number") return <SaisieNombre commun={commun} d={d} set={set} vide={vide}/>;
  return (
    <input {...commun} placeholder={vide} value={d.value == null ? "" : String(d.value)}
      onChange={(e) => set(e.target.value === "" ? null : e.target.value)}/>);
}

// Nombre : le texte tapé est gardé tel quel (« 2,5 » en cours de frappe) ; illisible → refusé à l'enregistrement.
function SaisieNombre({ commun, d, set, vide }) {
  const [texte, setTexte] = useState(null);
  const affiche = texte !== null && Object.is(lireNombre(texte), d.value) ? texte : d.value == null ? "" : String(d.value).replace(".", ",");
  return <input {...commun} placeholder={vide} inputMode="decimal" value={affiche} onChange={(e) => { setTexte(e.target.value); set(lireNombre(e.target.value)); }}/>;
}

function Champ({ f, d, onChange, s, T, desactive }) {
  return (
    <div data-releve-champ={f.key}>
      <div style={{ fontSize: 12, fontWeight: 700, color: T.textSub, marginBottom: 3 }}>
        {f.label}{f.unit ? ` (${f.unit})` : ""}{f.scope === "BUILDING" ? " · bâtiment" : ""}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <span style={{ flex: 1, minWidth: 0 }}><Saisie f={f} d={d} onChange={onChange} s={s} T={T} desactive={desactive}/></span>
        <label title={`État : ${STATUT_LIBELLE[d.status] ?? STATUT_LIBELLE.UNKNOWN}`} data-releve-etat={d.status}
          style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 12.5, whiteSpace: "nowrap", color: d.status === "TO_CONFIRM" ? T.text : T.textMuted }}>
          <input type="checkbox" aria-label={`À confirmer : ${f.label}`} checked={d.status === "TO_CONFIRM"} disabled={desactive}
            onChange={(e) => onChange(basculerAConfirmer(d, e.target.checked))}/> à confirmer
        </label>
      </div>
      {f.help && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 2 }}>{f.help}</div>}
    </div>
  );
}

function HauteursNiveau({ niveau, T }) {
  const ligne = (libelle, v) => (
    <div>{libelle} : {afficherMetres(v) ?? <span style={{ color: T.textMuted, fontStyle: "italic" }}>inconnue</span>}</div>);
  return (
    <div data-releve-hauteurs="" style={{ fontSize: 12.5, padding: "8px 10px", border: `1px dashed ${T.border}`, borderRadius: 10 }}>
      {ligne("Altitude du sol fini", niveau.altitude_m)}
      {ligne("Hauteur sous plafond courante", niveau.hsp_m)}
      {ligne("Épaisseur de plancher", niveau.epaisseur_plancher_m)}
      <div style={{ color: T.textMuted, fontSize: 11.5, marginTop: 4 }}>Ces hauteurs se modifient dans « Bâtiments et niveaux ». Hauteurs locales
        (ponctuelles, zones, rampants, poutres) : bibliothèque d'équipements sur le plan.</div>
    </div>
  );
}

function Rubrique({ sec, enregistre, onEnregistrer, s, T, niveau, desactive }) {
  const [brouillon, setBrouillon] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const modifie = Object.keys(brouillon).length > 0;
  const enregistrer = async () => {
    setEnvoi(true);
    const ok = await onEnregistrer(brouillon);
    setEnvoi(false);
    if (ok) setBrouillon({});
  };
  return (
    <div data-releve-rubrique-form={sec.key} style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 6 }}>
      {sec.key === "B" && <HauteursNiveau niveau={niveau} T={T}/>}
      {sec.fields.map((f) => <Champ key={f.key} f={f} d={valeurChamp(brouillon, enregistre, f.key)} s={s} T={T} desactive={desactive || envoi}
        onChange={(v) => setBrouillon((b) => ({ ...b, [f.key]: v }))}/>)}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" onClick={enregistrer} disabled={!modifie || envoi || desactive} style={s.boutonPrincipal(modifie && !envoi && !desactive)}>
          {envoi ? "Enregistrement…" : `Enregistrer la rubrique ${sec.key}`}</button>
        {modifie && <button type="button" onClick={() => setBrouillon({})} style={s.boutonDiscret}>Abandonner la saisie</button>}
      </div>
      <div style={{ fontSize: 11.5, color: T.textMuted }}>Enregistrement progressif : une valeur vide reste « inconnue » ; rien n'est supposé.</div>
    </div>
  );
}

/**
 * Rubriques A à F. `fiches` : { niveau, batiment } (vues) ; `bilan` : complétude par rubrique ;
 * `onEnregistrer(brouillon, rattachement)` → vrai si enregistré.
 */
export default function FicheRubriques({ T, s, fiches, bilan, niveau, niveaux, onEnregistrer, desactive }) {
  const enregistre = useMemo(() => ({ ...(fiches.batiment?.data || {}), ...(fiches.niveau?.data || {}) }), [fiches]);
  const [ouverte, setOuverte] = useState("A");
  return (
    <ol data-releve-rubriques="" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      {SECTIONS.map((sec) => {
        const c = bilan.sections.find((x) => x.key === sec.key)?.completeness ?? 0;
        const ouvert = ouverte === sec.key;
        return (
          <li key={sec.key} data-releve-rubrique={sec.key} style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "8px 10px" }}>
            <button type="button" onClick={() => setOuverte(ouvert ? null : sec.key)} aria-expanded={ouvert}
              style={{ display: "flex", gap: 8, alignItems: "center", width: "100%", background: "none", border: 0, padding: 0, cursor: "pointer", color: T.text, fontFamily: "inherit", fontSize: 13.5, textAlign: "left" }}>
              <span style={{ width: 22, height: 22, borderRadius: 11, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 12,
                background: c >= 1 ? s.etats.succes.fond : T.border, color: c >= 1 ? s.etats.succes.texte : T.text, border: `1px solid ${c >= 1 ? s.etats.succes.bord : "transparent"}` }}>{c >= 1 ? "✓" : sec.key}</span>
              <b style={{ flex: 1 }}>{sec.title}</b><span style={{ fontSize: 12, color: T.textMuted }}>{Math.round(c * 100)} %</span>
            </button>
            {ouvert && <Rubrique sec={sec} enregistre={enregistre} s={s} T={T} niveau={niveau} desactive={desactive} onEnregistrer={(b) => onEnregistrer(b, null)}/>}
            {ouvert && sec.key === "B" && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Rattachement des niveaux (alignement)</div>
                <RattachementNiveau T={T} s={s} fiche={fiches.niveau} niveau={niveau} niveaux={niveaux} desactive={desactive}
                  onEnregistrer={(al) => onEnregistrer({}, al)}/>
              </div>)}
          </li>);
      })}
    </ol>
  );
}
