// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — niveau actif à côté du plan : altitude Z, hauteur sous
// plafond, épaisseur de plancher (repris du formulaire « Niveau actif » de
// Profero Plan). Champ vide = inconnu : affiché « inconnue », jamais 0
// (règles de saisie : saisieNiveau.mjs, les mêmes que le tableau des niveaux).
// Écriture par le parent (onEnregistrer → etudesDonnees.modifierNiveau).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { afficherMetres, metresVersSaisie, validerNiveau } from "../saisieNiveau.js";

const CHAMPS = [
  { cle: "altitude", colonne: "altitude_m", libelle: "Altitude Z (m)" },
  { cle: "hsp", colonne: "hsp_m", libelle: "Hauteur sous plafond (m)" },
  { cle: "epaisseur", colonne: "epaisseur_plancher_m", libelle: "Épaisseur de plancher (m)" },
];
const formDe = (n) => Object.fromEntries(CHAMPS.map((c) => [c.cle, metresVersSaisie(n?.[c.colonne])]));

/** onEnregistrer({ libelle, altitudeM, epaisseurPlancherM, hspM }) → Promise<texte d'erreur | null>. */
export default function FicheNiveau({ T, s, niveau, lectureSeule = false, onEnregistrer }) {
  const [f, setF] = useState(() => formDe(niveau));
  const [envoi, setEnvoi] = useState({ enCours: false, erreurs: [], ok: false });
  useEffect(() => { setF(formDe(niveau)); }, [niveau?.id, niveau?.altitude_m, niveau?.hsp_m, niveau?.epaisseur_plancher_m]);
  const enregistrer = async () => {
    const v = validerNiveau({ libelle: niveau.libelle, ...f });
    if (!v.ok) { setEnvoi({ enCours: false, erreurs: v.erreurs, ok: false }); return; }
    setEnvoi({ enCours: true, erreurs: [], ok: false });
    const erreur = await onEnregistrer(v.valeurs);
    setEnvoi({ enCours: false, erreurs: erreur ? [`Enregistrement du niveau impossible : ${erreur}`] : [], ok: !erreur });
  };
  return (
    <div data-plan-v2-fiche-niveau={niveau.id} style={{ fontSize: 12.5 }}>
      <div style={{ fontWeight: 800, fontSize: 13.5 }}>Niveau actif : {niveau.libelle}</div>
      <div style={{ fontSize: 11.5, color: T.textMuted, margin: "2px 0 6px" }}>Champ vide = inconnu (aucune valeur supposée).</div>
      {lectureSeule ? CHAMPS.map((c) => (
        <div key={c.cle} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
          <span style={{ color: T.textSub }}>{c.libelle.replace(" (m)", "")}</span>
          <span data-plan-v2-niveau-valeur={c.cle}>{afficherMetres(niveau[c.colonne]) ?? <span style={s.inconnu}>inconnue</span>}</span>
        </div>
      )) : (<>
        {CHAMPS.map((c) => (
          <div key={c.cle} style={{ marginBottom: 6 }}>
            <label style={s.label}>{c.libelle}</label>
            <input value={f[c.cle]} disabled={envoi.enCours} inputMode="decimal" placeholder="vide = inconnue" style={s.input} aria-label={c.libelle}
              data-plan-v2-niveau-champ={c.cle} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, [c.cle]: v })); setEnvoi((x) => ({ ...x, ok: false })); }}/>
          </div>
        ))}
        {envoi.erreurs.length > 0 && <div style={{ ...s.erreur, fontSize: 12 }}>{envoi.erreurs.map((m, i) => <div key={i}>{m}</div>)}</div>}
        <button onClick={enregistrer} disabled={envoi.enCours} style={s.bouton(!envoi.enCours)} data-plan-v2-niveau-enregistrer="">
          {envoi.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
        {envoi.ok && <span style={{ marginLeft: 8, color: "#15803d", fontWeight: 700 }}>Enregistré.</span>}
      </>)}
    </div>
  );
}
