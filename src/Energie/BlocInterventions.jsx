// src/Energie/BlocInterventions.jsx — morceaux d'écran des interventions sur
// le parc (projet Pôle Énergie, tâche 1.3a), partagés par la page « Parc »
// (historique d'un équipement + « Nouvelle intervention ») et la page
// « Interventions » (liste, « à valider », Valider / Rejeter).
//
// Règles : interventions.mjs (module pur). Lecture / écriture :
// interventionsDonnees.js. La base refuse toute modification d'une
// intervention validée ou rejetée ; ici, les boutons ne s'affichent pas.
import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Hourglass } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import {
  TYPES_INTERVENTION, RESULTATS_ETANCHEITE, interventionVide, erreursSaisie, libelleTypeIntervention, libelleStatut,
  estEnAttente, kgTexte, mesuresVersTexte, motifRejetValide,
} from "./interventions.js";
import { FLUIDES_PROPOSES, dateFr, NON_RENSEIGNE } from "./parcEquipements.js";
import { creerIntervention, validerIntervention, rejeterIntervention } from "./interventionsDonnees.js";
import { chargerReferentielMiseEnService } from "../Renovation/miseEnServiceClimDonnees.js";
import { listeTechniciens } from "../Renovation/miseEnServiceClim.js";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 };
const bouton = (T, plein, couleur) => ({
  display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit",
  fontSize: FONT.sm.size, fontWeight: 700, border: plein ? "none" : `1px solid ${T?.border}`, background: plein ? couleur : "transparent", color: plein ? "#fff" : (couleur || T?.text),
});

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

/** Pastille de statut : « En attente de validation », « Validée par… », « Rejetée… ». */
export function StatutIntervention({ intervention, T }) {
  const i = intervention;
  const couleur = i?.statut === "validee" ? "#16a34a" : i?.statut === "rejetee" ? "#94a3b8" : "#b45309";
  const icone = i?.statut === "validee" ? CheckCircle2 : i?.statut === "rejetee" ? XCircle : Hourglass;
  return (
    <span data-statut-intervention={i?.statut} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, color: couleur, fontWeight: 700 }}>
      <Icon as={icone} size={13} color={couleur} /> {libelleStatut(i)}
    </span>
  );
}

/** Détail d'une intervention (poids, résultat, mesures, BSFF, photos). */
export function DetailIntervention({ intervention: i, T }) {
  const mesures = mesuresVersTexte(i?.mesures);
  const lignes = [
    ["Technicien", [i?.technicien_nom, i?.technicien_attestation ? `attestation ${i.technicien_attestation}` : ""].filter(Boolean).join(" — ") || NON_RENSEIGNE],
    ["Fluide", i?.fluide || NON_RENSEIGNE],
    ["Chargé", kgTexte(i?.kg_charges)],
    ["Récupéré", kgTexte(i?.kg_recuperes)],
  ];
  if (i?.type === "controle_etancheite" || i?.resultat_etancheite) {
    lignes.push(["Étanchéité", i?.resultat_etancheite === "fuite" ? `Fuite détectée — ${i?.localisation_fuite || "localisation non renseignée"}` : i?.resultat_etancheite === "ok" ? "OK, aucune fuite" : NON_RENSEIGNE]);
  }
  if (i?.numero_bsff) lignes.push(["N° BSFF", i.numero_bsff]);
  if (Array.isArray(i?.photos) && i.photos.length) lignes.push(["Photos (références)", i.photos.map((p) => (typeof p === "object" && p ? p.reference || p.chemin : p)).join(", ")]);
  if (i?.observations) lignes.push(["Observations", i.observations]);
  return (
    <div style={{ fontSize: FONT.xs.size + 1, color: T?.textSub, marginTop: 4 }}>
      {lignes.map(([k, v]) => <div key={k}><b>{k} :</b> {v}</div>)}
      {mesures && <details style={{ marginTop: 3 }}><summary style={{ cursor: "pointer" }}>Mesures</summary><pre style={{ margin: "4px 0 0", whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{mesures}</pre></details>}
    </div>
  );
}

/**
 * Boutons Valider / Rejeter (bureau seulement, intervention encore saisie).
 * `peutValider` : faux pour un ouvrier (l'écran ne propose rien ; la base refuse aussi).
 */
export function ActionsValidation({ intervention, T, auteur, peutValider, onFait }) {
  const [rejet, setRejet] = useState(null);   // null | motif en cours
  const [encours, setEncours] = useState(false);
  const [erreur, setErreur] = useState(null);
  if (!peutValider || !estEnAttente(intervention)) return null;
  const agir = async (f) => {
    setEncours(true); setErreur(null);
    const r = await f();
    setEncours(false);
    if (r.erreur) { setErreur(r.erreur); return; }
    setRejet(null);
    onFait?.(r.ligne);
  };
  const vert = "#16a34a";
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 6 }}>
      {rejet === null ? (
        <>
          <button data-action="valider" disabled={encours} style={bouton(T, true, vert)}
            onClick={() => agir(() => validerIntervention(intervention.id, auteur, { updatedAt: intervention.updated_at }))}>
            <Icon as={CheckCircle2} size={14} color="#fff" /> Valider
          </button>
          <button data-action="rejeter" disabled={encours} style={bouton(T, false, "#ef4444")} onClick={() => setRejet("")}>
            <Icon as={XCircle} size={14} color="#ef4444" /> Rejeter
          </button>
        </>
      ) : (
        <>
          <input autoFocus value={rejet} placeholder="Motif du rejet (obligatoire)" onChange={(e) => setRejet(e.target.value)} style={{ ...champ(T), width: 260 }} />
          <button data-action="confirmer-rejet" disabled={encours || !motifRejetValide(rejet)} style={bouton(T, true, "#ef4444")}
            onClick={() => agir(() => rejeterIntervention(intervention.id, rejet, auteur, { updatedAt: intervention.updated_at }))}>
            Confirmer le rejet
          </button>
          <button disabled={encours} style={bouton(T, false)} onClick={() => setRejet(null)}>Annuler</button>
        </>
      )}
      {erreur && <span style={{ fontSize: FONT.xs.size, color: "#ef4444" }}>Non enregistré : {erreur}</span>}
    </div>
  );
}

/** Historique d'un équipement (le plus récent d'abord), avec statut et détail. */
export function HistoriqueInterventions({ historique, T, auteur, peutValider, onChange }) {
  if (!historique?.length) return <p style={{ fontSize: FONT.sm.size, color: T?.textMuted, margin: "6px 0" }}>Aucune intervention enregistrée pour cet équipement.</p>;
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0" }}>
      {historique.map((i) => (
        <li key={i.id} data-intervention={i.id} style={{ padding: "8px 0", borderTop: `1px solid ${T?.border}` }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "baseline" }}>
            <b>{dateFr(String(i.date_intervention || "").slice(0, 10)) || "date non renseignée"}</b>
            <span>{libelleTypeIntervention(i.type)}</span>
            {i.mise_en_service_id && <span style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>(fiche de mise en service signée)</span>}
            <StatutIntervention intervention={i} T={T} />
          </div>
          <DetailIntervention intervention={i} T={T} />
          <ActionsValidation intervention={i} T={T} auteur={auteur} peutValider={peutValider} onFait={onChange} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Formulaire « Nouvelle intervention » pour un équipement. L'intervention est
 * créée « saisie » ; le bureau peut cocher « valider tout de suite ».
 */
export function FormulaireIntervention({ equipement, T, auteur, aujourdhui, peutValider, onFini, onAnnuler }) {
  const acc = getBranchAccent("energie");
  const [s, setS] = useState(() => interventionVide(equipement, aujourdhui));
  const [techniciens, setTechniciens] = useState({ liste: null, erreur: null });
  const [validerDirect, setValiderDirect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  useEffect(() => {
    chargerReferentielMiseEnService().then((r) => setTechniciens({ liste: r.techniciens, erreur: r.erreur }));
  }, []);
  const maj = (patch) => setS((x) => ({ ...x, ...patch }));
  const noms = listeTechniciens(techniciens.liste || [], s.technicien_nom);

  const enregistrer = async () => {
    const erreurs = erreursSaisie(s);
    if (erreurs.length) { setMessage(`À corriger avant d'enregistrer : ${erreurs.join(" ; ")}.`); return; }
    setSaving(true);
    const r = await creerIntervention(s, auteur);
    if (r.erreur) { setSaving(false); setMessage(`Non enregistrée : ${r.erreur}`); return; }
    if (validerDirect && peutValider) {
      const v = await validerIntervention(r.ligne.id, auteur, { updatedAt: r.ligne.updated_at });
      setSaving(false);
      if (v.erreur) { setMessage(`Intervention enregistrée, mais non validée : ${v.erreur}. Elle reste « en attente de validation ».`); onFini?.(r.ligne, { garderOuvert: true }); return; }
      onFini?.(v.ligne);
      return;
    }
    setSaving(false);
    onFini?.(r.ligne);
  };

  return (
    <div data-formulaire="intervention" style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.lg, padding: 14, marginTop: 10, background: T?.card }}>
      <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 10px" }}>Nouvelle intervention</h3>
      <div style={grille}>
        <Champ label="Type *" T={T}>
          <select style={champ(T)} value={s.type} onChange={(e) => maj({ type: e.target.value })}>
            {TYPES_INTERVENTION.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Champ>
        <Champ label="Date *" T={T}><input type="date" style={champ(T)} value={s.date_intervention} onChange={(e) => maj({ date_intervention: e.target.value })} /></Champ>
        <Champ label="Technicien (liste des ouvriers)" T={T}>
          <select style={champ(T)} value={s.technicien_nom} onChange={(e) => maj({ technicien_nom: e.target.value })}>
            <option value="">— non renseigné —</option>
            {noms.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          {techniciens.erreur && <span style={{ fontSize: FONT.xs.size, color: "#ef4444" }}>Liste des ouvriers illisible : {techniciens.erreur}</span>}
        </Champ>
        <Champ label="N° d'attestation d'aptitude" T={T}><input style={champ(T)} value={s.technicien_attestation} onChange={(e) => maj({ technicien_attestation: e.target.value })} /></Champ>
      </div>
      <div style={{ ...grille, marginTop: 10 }}>
        <Champ label="Fluide" T={T}>
          <input style={champ(T)} list="intervention-fluides" value={s.fluide} onChange={(e) => maj({ fluide: e.target.value })} />
          <datalist id="intervention-fluides">{FLUIDES_PROPOSES.map((f) => <option key={f} value={f} />)}</datalist>
        </Champ>
        <Champ label="Kg chargés" T={T}><input style={champ(T)} inputMode="decimal" value={s.kg_charges} onChange={(e) => maj({ kg_charges: e.target.value })} /></Champ>
        <Champ label={s.type === "recuperation" ? "Kg récupérés *" : "Kg récupérés"} T={T}><input style={champ(T)} inputMode="decimal" value={s.kg_recuperes} onChange={(e) => maj({ kg_recuperes: e.target.value })} /></Champ>
        <Champ label="N° BSFF" T={T}><input style={champ(T)} value={s.numero_bsff} placeholder="(plus tard : Trackdéchets)" onChange={(e) => maj({ numero_bsff: e.target.value })} /></Champ>
      </div>
      <div style={{ ...grille, marginTop: 10 }}>
        <Champ label={s.type === "controle_etancheite" ? "Résultat du contrôle d'étanchéité *" : "Résultat du contrôle d'étanchéité"} T={T}>
          <select style={champ(T)} value={s.resultat_etancheite} onChange={(e) => maj({ resultat_etancheite: e.target.value })}>
            <option value="">— non contrôlé —</option>
            {RESULTATS_ETANCHEITE.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Champ>
        {s.resultat_etancheite === "fuite" && (
          <Champ label="Localisation de la fuite *" T={T}><input style={champ(T)} value={s.localisation_fuite} onChange={(e) => maj({ localisation_fuite: e.target.value })} /></Champ>
        )}
      </div>
      <div style={{ ...grille, marginTop: 10 }}>
        <Champ label="Mesures (une par ligne, « nom : valeur »)" T={T}>
          <textarea rows={3} style={champ(T)} value={s.mesures} placeholder={"pression HP bar : 18\nsoufflage °C : 12"} onChange={(e) => maj({ mesures: e.target.value })} />
        </Champ>
        <Champ label="Observations" T={T}><textarea rows={3} style={champ(T)} value={s.observations} onChange={(e) => maj({ observations: e.target.value })} /></Champ>
        <Champ label="Photos (références, une par ligne)" T={T}>
          <textarea rows={3} style={champ(T)} value={s.photos} placeholder="Le dépôt des photos viendra plus tard" onChange={(e) => maj({ photos: e.target.value })} />
        </Champ>
      </div>
      {peutValider && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, marginTop: 10 }}>
          <input type="checkbox" checked={validerDirect} onChange={(e) => setValiderDirect(e.target.checked)} />
          Valider tout de suite (saisie faite au bureau)
        </label>
      )}
      {message && <div role="status" style={{ marginTop: 8, fontSize: FONT.sm.size, color: "#ef4444" }}>{message}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button disabled={saving} onClick={enregistrer} style={{ ...bouton(T, true, acc.accent), padding: "9px 16px" }}>{saving ? "Enregistrement…" : "Enregistrer l'intervention"}</button>
        <button disabled={saving} onClick={onAnnuler} style={{ ...bouton(T, false), padding: "9px 16px" }}>Annuler</button>
      </div>
    </div>
  );
}
