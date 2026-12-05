// « Créer ce fournisseur » depuis un document lu, dans « Scanner un document »
// (administrateurs : facture de chantier, facture ou ticket de frais
// généraux). Petit formulaire pré-rempli avec ce que la lecture a trouvé,
// vérifié avant enregistrement ; une valeur non lue reste vide, marquée
// « illisible » (jamais inventée).
//
// Même création que Rapprochement factures : creationFournisseur.mjs (règles,
// anti-doublon) et creationFournisseurDonnees.js (écriture). Si un
// fournisseur au même n° de TVA ou au même nom existe, il est proposé
// (« l'utiliser ») au lieu d'en créer un second.
import React, { useMemo, useState } from "react";
import { brouillonFournisseurDepuisLecture, chercherFournisseurExistant, messageFournisseurExistant, controlerNouveauFournisseur } from "./creationFournisseur.js";
import { creerFournisseur } from "./creationFournisseurDonnees";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { Loader2, Plus, Check, AlertTriangle } from "lucide-react";

/**
 * @param {{ T, acc, lecture: { nom?: string, tva?: string }, fournisseurs: Array,
 *   colonnes?: string, libelleBouton?: string,
 *   onChoisi: (fournisseur: object, { cree: boolean }) => void }} props
 *   onChoisi : appelé avec le fournisseur créé, ou avec le fournisseur
 *   existant que l'utilisateur a choisi d'utiliser.
 */
export default function CreationFournisseurScan({ T, acc, lecture = {}, fournisseurs = [], colonnes, libelleBouton = "Créer ce fournisseur", onChoisi }) {
  const [ouvert, setOuvert] = useState(false);
  const [brouillon, setBrouillon] = useState({ nom: "", tva: "", illisibles: [] });
  const [confirmeProche, setConfirmeProche] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [existantServeur, setExistantServeur] = useState(null);

  // Anti-doublon pendant la saisie, sur la liste déjà chargée ; la création
  // refait le même contrôle sur la liste à jour de la base.
  const existantLocal = useMemo(
    () => (ouvert ? chercherFournisseurExistant(brouillon, fournisseurs) : { fournisseur: null, par: null }),
    [ouvert, brouillon, fournisseurs],
  );
  const existant = existantServeur || (existantLocal.fournisseur ? existantLocal : null);
  const controle = controlerNouveauFournisseur(brouillon, fournisseurs, { confirmeProche });

  const input = { width: "100%", boxSizing: "border-box", padding: "10px 12px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none" };
  const label = { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6, marginTop: SPACING.sm };
  const btn = (primaire, disabled) => ({
    padding: "10px 14px", borderRadius: RADIUS.md, fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size,
    border: primaire ? "none" : `1px solid ${T.border}`, background: primaire ? (disabled ? T.border : acc.accent) : T.surface,
    color: primaire ? (disabled ? T.textSub : acc.onAccent) : T.text, cursor: disabled ? "not-allowed" : "pointer",
    display: "inline-flex", alignItems: "center", gap: 6,
  });

  const ouvrir = () => {
    setBrouillon(brouillonFournisseurDepuisLecture(lecture));
    setConfirmeProche(false); setErreur(""); setExistantServeur(null); setOuvert(true);
  };
  const changer = (k) => (e) => { setErreur(""); setExistantServeur(null); setConfirmeProche(false); setBrouillon((b) => ({ ...b, [k]: e.target.value })); };
  const utiliser = (f) => { setOuvert(false); onChoisi?.(f, { cree: false }); };

  const creer = async () => {
    if (enCours || !controle.ok) return;
    setEnCours(true); setErreur("");
    const r = await creerFournisseur(brouillon, { colonnes, confirmeProche });
    setEnCours(false);
    if (r.fournisseur) { setOuvert(false); onChoisi?.(r.fournisseur, { cree: true }); return; }
    if (r.existant?.fournisseur) { setExistantServeur(r.existant); return; }
    setErreur(r.erreur || "Création impossible : erreur inconnue");
  };

  if (!ouvert) {
    return (
      <button type="button" onClick={ouvrir} data-creer-fournisseur style={{ ...btn(false, false), marginTop: SPACING.sm }}>
        <Icon as={Plus} size={16} /> {libelleBouton}
      </button>
    );
  }

  const illisible = (k) => brouillon.illisibles.includes(k) && !String(brouillon[k] || "").trim();
  return (
    <div data-formulaire-fournisseur style={{ marginTop: SPACING.sm, padding: SPACING.md, borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontSize: FONT.sm.size }}>
      <div style={{ fontWeight: 800 }}>Nouveau fournisseur</div>
      <div style={{ color: T.textSub, marginTop: 2 }}>Pré-rempli avec ce que la lecture a trouvé : vérifie avant d'enregistrer.</div>

      <label style={label}>Nom (obligatoire)</label>
      <input value={brouillon.nom} onChange={changer("nom")} placeholder="illisible — à saisir" style={{ ...input, borderColor: illisible("nom") ? SEMANTIC.warning.border : T.border }} />
      {illisible("nom") && <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 4 }}>Illisible sur le document</div>}

      <label style={label}>N° de TVA intracommunautaire (facultatif)</label>
      <input value={brouillon.tva} onChange={changer("tva")} placeholder="illisible" style={{ ...input, borderColor: illisible("tva") ? SEMANTIC.warning.border : T.border }} />
      {illisible("tva") && <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 4 }}>Illisible sur le document (laissé vide)</div>}

      <div style={{ color: T.textSub, marginTop: SPACING.sm, fontSize: FONT.xs.size }}>
        Même fiche que depuis Rapprochement factures : nom et n° de TVA. E-mail, mode de paiement et le reste se complètent ensuite dans la fiche du fournisseur.
      </div>

      {existant && (
        <div style={{ marginTop: SPACING.sm, padding: "10px 12px", borderRadius: RADIUS.md, background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
          <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
            <Icon as={AlertTriangle} size={16} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{messageFournisseurExistant(existant)}{existant.par !== "proche" ? " Aucun second fournisseur ne sera créé." : ""}</span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: SPACING.sm }}>
            <button type="button" onClick={() => utiliser(existant.fournisseur)} style={btn(true, false)}>
              <Icon as={Check} size={16} /> Utiliser {existant.fournisseur.nom}
            </button>
            {existant.par === "proche" && !confirmeProche && !existantServeur && (
              <button type="button" onClick={() => setConfirmeProche(true)} style={btn(false, false)}>Non, ce n'est pas lui</button>
            )}
          </div>
        </div>
      )}
      {!existant && controle.erreur && brouillon.nom.trim() && <div style={{ marginTop: SPACING.sm, color: SEMANTIC.danger.color }}>{controle.erreur}</div>}
      {erreur && <div style={{ marginTop: SPACING.sm, color: SEMANTIC.danger.color }}>{erreur}</div>}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: SPACING.md }}>
        <button type="button" onClick={creer} disabled={enCours || !controle.ok || !!existantServeur} style={btn(true, enCours || !controle.ok || !!existantServeur)}>
          {enCours ? <Icon as={Loader2} size={16} className="spin" /> : <Icon as={Plus} size={16} />}
          {enCours ? "Création…" : "Créer et choisir ce fournisseur"}
        </button>
        <button type="button" onClick={() => setOuvert(false)} disabled={enCours} style={btn(false, enCours)}>Annuler</button>
      </div>
    </div>
  );
}
