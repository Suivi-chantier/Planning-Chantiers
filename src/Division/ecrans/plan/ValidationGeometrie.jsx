// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — « Vérifier surfaces et contours » et « Valider la
// géométrie » (étapes 4 et 6 de l'espace Relevé de Profero Plan) :
//   - contours invalides ou ouverts (analyserPlan, rapport d'import) ;
//   - blocages de la validation sur l'état courant (analyserPlan) ;
//   - statut du niveau (non validée, validée, à revalider, refusée) ;
//   - échelle à confirmer, cote de contrôle facultative mesurée avec l'outil
//     « Mesure » du plan (écart toléré 1 %) ;
//   - bouton « Valider la géométrie » (enregistré par le parent).
// Une demande refusée est enregistrée et affichée avec ses raisons.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { LIBELLES_STATUT, lireLongueurReelle, texteMesure } from "../../niveaux/niveaux.js";
import ContoursInvalides from "./ContoursInvalides.jsx";
import { VAR, tonStatut } from "../couleursPlan.js";

// Couleurs d'état : couleursPlan.mjs (TON_STATUT), lisibles en clair et en sombre.

export function Pastille({ statut, prefixe = "" }) {
  const c = VAR.etat[tonStatut(statut)];
  return (
    <span data-plan-v2-statut-geometrie={statut} style={{ display: "inline-block", padding: "1px 8px", borderRadius: 999, fontSize: 12, fontWeight: 700, color: c.texte, border: `1px solid ${c.bord}`, background: c.fond }}>
      {prefixe}{LIBELLES_STATUT[statut] || statut}
    </span>
  );
}

function Alerte({ ton, titre, children }) {
  const c = VAR.etat[ton];
  return (
    <div style={{ borderLeft: `3px solid ${c.bord}`, padding: "4px 8px", margin: "4px 0", fontSize: 13 }}>
      {titre && <div style={{ fontWeight: 800, color: c.texte }}>{titre}</div>}
      {children}
    </div>
  );
}

/**
 * statut : statut du niveau (statutNiveau) ; null pendant la lecture ; erreurStatut : lecture en échec.
 * analyse : analyserPlan du moteur ; rapport : rapport d'import (contours ouverts) ; mesure : dernière mesure.
 * contours : contours invalides à corriger (contoursInvalides) ; localiser(id) : les montrer sur le plan.
 * onValider({ echelleConfirmee, reference }) → Promise<{ validation, refus, conflit, erreur }>.
 */
export default function ValidationGeometrie({ T, s, statut, erreurStatut = null, analyse, rapport, mesure, lectureSeule = false, onValider, onRecharger, contours = [], localiser = null }) {
  const [echelle, setEchelle] = useState(false);
  const [attendue, setAttendue] = useState("");
  const [envoi, setEnvoi] = useState({ enCours: false, resultat: null });
  const polygones = analyse?.geometrie?.polygones || [];
  const invalides = polygones.filter((p) => !p.valide).length;
  const ouverts = (rapport?.warnings || []).filter((w) => w.code === "CONTOUR_INCOMPLETE").length;
  const blocages = analyse?.validation_geometrie?.blocages ?? null;
  const longueur = lireLongueurReelle(attendue);

  const valider = async () => {
    if (longueur.erreur) return;
    const reference = mesure && longueur.valeur !== null ? { a: mesure.a, b: mesure.b, expected_m: longueur.valeur } : null;
    setEnvoi({ enCours: true, resultat: null });
    const r = await onValider({ echelleConfirmee: echelle, reference });
    setEnvoi({ enCours: false, resultat: r });
  };
  const r = envoi.resultat;
  const v = r?.validation;

  return (
    <div data-plan-v2-validation="" style={{ fontSize: 13 }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>Surfaces et contours</div>
      {!analyse ? <div style={s.inconnu}>Contrôle inconnu (analyse indisponible).</div> : (<>
        {invalides > 0 && <Alerte ton="bloquant">{invalides} contour(s) invalide(s).</Alerte>}
        {ouverts > 0 && <Alerte ton="reserve">{ouverts} contour(s) ouvert(s) signalé(s), jamais refermés automatiquement.</Alerte>}
        {!invalides && !ouverts && <Alerte ton="succes">Contours fermés et valides.</Alerte>}
      </>)}

      <div style={{ fontWeight: 800, fontSize: 14, margin: "8px 0 4px" }}>Valider la géométrie</div>
      <div>Statut : {erreurStatut ? <span style={s.inconnu}>inconnu ({erreurStatut})</span> : statut ? <Pastille statut={statut.geometry.status}/> : "…"}</div>
      {blocages === null ? <div style={s.inconnu}>Blocages inconnus (analyse indisponible).</div>
        : blocages.map((b) => (
          <Alerte key={b.code} ton="bloquant"><span data-plan-v2-blocage={b.code}>{b.message}</span>
            {b.code === "GEOMETRY_INVALID" && <ContoursInvalides contours={contours} localiser={localiser}/>}</Alerte>
        ))}
      {!lectureSeule && (<>
        <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
          <input type="checkbox" checked={echelle} onChange={(e) => setEchelle(e.target.checked)} data-plan-v2-echelle=""/> J'ai vérifié l'échelle du plan
        </label>
        <div style={{ fontSize: 12, color: T.textSub }}>Cote de contrôle facultative : mesurez un segment connu avec l'outil <b>Mesure</b> du plan, puis saisissez sa longueur réelle.</div>
        {mesure ? (
          <div style={{ marginTop: 4 }}>
            <label style={s.label}>Mesuré : {texteMesure(mesure.distance_m)} — longueur réelle (m)</label>
            <input value={attendue} onChange={(e) => setAttendue(e.target.value)} inputMode="decimal" style={{ ...s.input, maxWidth: 140 }} aria-label="Longueur réelle" data-plan-v2-longueur-reelle=""/>
            {longueur.erreur && <div style={{ ...s.erreur, fontSize: 12 }}>{longueur.erreur}</div>}
          </div>
        ) : <div style={{ fontSize: 12, color: T.textSub, fontStyle: "italic" }}>Aucune mesure en cours.</div>}
        <button onClick={valider} disabled={envoi.enCours || !!longueur.erreur} style={{ ...s.boutonPrincipal(!envoi.enCours && !longueur.erreur), marginTop: 8 }} data-plan-v2-valider-geometrie="" data-plan-cible-action="valider-geometrie">
          {envoi.enCours ? "Validation…" : "Valider la géométrie"}
        </button>
      </>)}
      {r?.erreur && (
        <div style={{ ...s.erreur, marginTop: 8 }}>{r.erreur}
          {r.conflit && onRecharger && <button onClick={onRecharger} style={{ ...s.boutonDiscret, marginLeft: 8 }}>Recharger</button>}
        </div>
      )}
      {v && (
        <Alerte ton={v.statut === "REFUSED" ? "bloquant" : "succes"} titre={`Géométrie ${v.statut === "REFUSED" ? "refusée" : "validée"} (v${v.version_plan})`}>
          {v.bloquants.map((b, i) => <div key={i}>{String(b.message)}</div>)}
        </Alerte>
      )}
      {statut && !statut.available_for_generator && <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>Le générateur exige une géométrie validée sur la version courante.</div>}
    </div>
  );
}
