// src/Renovation/BlocExecutionChantier.jsx — bloc « Exécution » de la fiche
// chantier et indicateur « Sous-traité — <sous-traitant> » du bandeau
// (projet Chantiers sous-traités, tâche 2 ; docs/projets/chantiers-sous-traites.md).
//
// Ce que fait le bloc : régler le mode d'exécution (Interne / Sous-traité),
// choisir ou créer (nom seul) le sous-traitant, saisir le montant HT du
// contrat et les dates d'intervention prévues — tout est facultatif.
// Enregistrement : `onEnregistrer(champs)`, fourni par la fiche, qui passe par
// le circuit des chantiers (saveConfig("chantiers") → chantiersTables.mjs).
// Règles et contrôles : reglageSousTraitance.mjs (module pur).
//
// Tâche 12 : « Consignes pour le sous-traitant » (texte libre, lu par le
// sous-traitant dans son espace), enregistrées à part par le même circuit.
//
// Aucun chiffre n'est calculé ni modifié ici : la marge, le phasage et le
// planning ne lisent pas encore ce réglage (tâches suivantes du projet).
import React, { useEffect, useState } from "react";
import { HardHat, Check, Plus, AlertTriangle, Users } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { MODE_INTERNE, MODE_SOUS_TRAITE, MODES_EXECUTION, LIBELLES_MODE_EXECUTION, estSousTraite } from "./sousTraitance.js";
import { brouillonExecution, validerExecution, optionsSousTraitants, libelleIndicateurSousTraite,
  brouillonConsignes, validerConsignes, CONSIGNES_LONGUEUR_MAX } from "./reglageSousTraitance.js";
import { chargerFournisseursSousTraitance, creerSousTraitantRapide, marquerSousTraitant } from "./sousTraitantsDonnees.js";

// ─── Liste des fournisseurs partagée par le bloc et l'indicateur du bandeau ─
// Une seule lecture par ouverture de page ; relue après une création.
let cacheFournisseurs = null;     // { fournisseurs, erreur } | null
let lectureEnCours = null;
const abonnes = new Set();
function relireFournisseurs() {
  lectureEnCours = chargerFournisseursSousTraitance().then((r) => {
    cacheFournisseurs = r; lectureEnCours = null;
    abonnes.forEach((f) => f(r));
    return r;
  });
  return lectureEnCours;
}
function useFournisseursSousTraitance(actif = true) {
  const [etat, setEtat] = useState(cacheFournisseurs);
  useEffect(() => {
    if (!actif) return undefined;
    abonnes.add(setEtat);
    if (cacheFournisseurs) setEtat(cacheFournisseurs);
    else if (!lectureEnCours) relireFournisseurs();
    return () => { abonnes.delete(setEtat); };
  }, [actif]);
  return etat;
}

/** Pastille du bandeau : rien pour un chantier interne. */
export function IndicateurSousTraite({ chantier, couleur = "#fff" }) {
  const sousTraite = estSousTraite(chantier);
  const lu = useFournisseursSousTraitance(sousTraite && !!chantier?.sous_traitant_id);
  if (!sousTraite) return null;
  const libelle = chantier?.sous_traitant_id && !lu ? "Sous-traité — …" : libelleIndicateurSousTraite(chantier, lu?.fournisseurs || []);
  if (!libelle) return null;
  return (
    <span data-indicateur-sous-traite style={{
      display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 10px", borderRadius: RADIUS.pill,
      border: `1px solid ${couleur}`, color: couleur, fontSize: FONT.xs.size, fontWeight: 700, whiteSpace: "nowrap",
    }}>
      <Icon as={Users} size={11}/>
      {libelle}
    </span>
  );
}

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });

/**
 * Consignes pour le sous-traitant : texte lu tel quel dans son espace. Saisie
 * et enregistrement indépendants du réglage (un chantier déjà sous-traité).
 */
function ConsignesSousTraitant({ chantier, onEnregistrer, T, bouton }) {
  const lectureSeule = !onEnregistrer;
  const initial = brouillonConsignes(chantier);
  const [texte, setTexte] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  useEffect(() => { setTexte(initial); setMessage(null); }, [chantier?.id, initial]);
  const modifie = texte !== initial;
  const enregistrer = async () => {
    const v = validerConsignes(texte);
    if (!v.ok) { setMessage({ type: "err", texte: v.erreurs.join(" ") }); return; }
    setSaving(true);
    const r = await onEnregistrer(v.champs);
    setSaving(false);
    setMessage(r?.ok ? { type: "ok", texte: "Consignes enregistrées : le sous-traitant les voit dans son espace." } : { type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") });
  };
  return (
    <div data-consignes-sous-traitant style={{ marginTop: 14 }}>
      <label style={etiquette(T)} htmlFor="exec-consignes">Consignes pour le sous-traitant (il les lit dans son espace)</label>
      <textarea id="exec-consignes" rows={4} maxLength={CONSIGNES_LONGUEUR_MAX} disabled={lectureSeule} value={texte}
        onChange={(e) => { setTexte(e.target.value); setMessage(null); }}
        placeholder="Accès, horaires, clés, points d'attention… Rien d'interne : le sous-traitant lit ce texte tel quel."
        style={{ ...champ(T), resize: "vertical", lineHeight: 1.45 }}/>
      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
      )}
      {!lectureSeule && modifie && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" onClick={() => { setTexte(initial); setMessage(null); }} disabled={saving} style={bouton(false)}>Annuler</button>
          <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
            <Icon as={Check} size={12}/> {saving ? "Enregistrement…" : "Enregistrer les consignes"}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * @param {object}   chantier      chantier sélectionné (objet de l'application)
 * @param {Function} onEnregistrer (champs) => Promise<{ ok, erreur }> ; null = lecture seule
 */
export default function BlocExecutionChantier({ chantier, onEnregistrer = null, T, acc, carte, titre }) {
  const lectureSeule = !onEnregistrer;
  const [b, setB] = useState(() => brouillonExecution(chantier));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);   // { type: "ok" | "err", texte }
  const [nouveauNom, setNouveauNom] = useState("");
  const [creation, setCreation] = useState(false);
  const [existant, setExistant] = useState(null);  // { fournisseur, par }
  const lu = useFournisseursSousTraitance(true);
  // À chaque ouverture du bloc, liste relue (un sous-traitant créé dans Réglages apparaît).
  useEffect(() => { relireFournisseurs(); }, []);

  // Autre chantier, ou chantier relu : le formulaire repart des valeurs enregistrées.
  const signature = [chantier?.id, chantier?.mode_execution, chantier?.sous_traitant_id,
    chantier?.montant_sous_traite_ht, chantier?.intervention_debut, chantier?.intervention_fin].join("|");
  useEffect(() => { setB(brouillonExecution(chantier)); setMessage(null); setExistant(null); setNouveauNom(""); }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  const initial = brouillonExecution(chantier);
  const modifie = JSON.stringify(initial) !== JSON.stringify(b);
  const options = optionsSousTraitants(lu?.fournisseurs || [], b.sousTraitantId);
  const sousTraite = b.mode === MODE_SOUS_TRAITE;

  const enregistrer = async () => {
    const v = validerExecution(b);
    if (!v.ok) { setMessage({ type: "err", texte: v.erreurs.join(" ") }); return; }
    setSaving(true);
    const r = await onEnregistrer(v.champs);
    setSaving(false);
    setMessage(r?.ok ? { type: "ok", texte: "Réglage enregistré." } : { type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") });
  };

  const choisir = (f) => {
    setB((p) => ({ ...p, sousTraitantId: String(f.id) }));
    setNouveauNom(""); setExistant(null);
  };

  const creer = async (confirmeProche = false) => {
    const nom = nouveauNom.trim();
    if (!nom) return;
    setCreation(true); setMessage(null);
    const r = await creerSousTraitantRapide(nom, { confirmeProche });
    setCreation(false);
    if (r.fournisseur) {
      await relireFournisseurs();
      choisir(r.fournisseur);
      setMessage({ type: "ok", texte: `Sous-traitant « ${r.fournisseur.nom} » créé. Pense à enregistrer le réglage.` });
      return;
    }
    if (r.existant?.fournisseur) { setExistant(r.existant); setMessage({ type: "err", texte: r.erreur }); return; }
    setMessage({ type: "err", texte: r.erreur || "Création impossible." });
  };

  const utiliserExistant = async () => {
    const f = existant?.fournisseur;
    if (!f) return;
    if (f.est_sous_traitant !== true) {
      setCreation(true);
      const r = await marquerSousTraitant(f.id);
      setCreation(false);
      if (r.erreur) { setMessage({ type: "err", texte: r.erreur }); return; }
      await relireFournisseurs();
    }
    choisir(f);
    setMessage({ type: "ok", texte: `« ${f.nom} » choisi comme sous-traitant. Pense à enregistrer le réglage.` });
  };

  const bouton = (actif) => ({
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: RADIUS.md,
    border: actif ? "none" : `1px solid ${T?.border}`, background: actif ? acc.accent : "transparent",
    color: actif ? acc.onAccent : T?.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700,
    cursor: lectureSeule ? "default" : "pointer",
  });

  return (
    <div style={carte} data-bloc-execution>
      <div style={titre}>
        <Icon as={HardHat} size={13}/> Exécution
      </div>

      <div role="radiogroup" aria-label="Mode d'exécution" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {MODES_EXECUTION.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={b.mode === m} disabled={lectureSeule}
            onClick={() => setB((p) => ({ ...p, mode: m }))} style={bouton(b.mode === m)}>
            {b.mode === m && <Icon as={Check} size={12}/>}
            {LIBELLES_MODE_EXECUTION[m]}
          </button>
        ))}
      </div>

      {!sousTraite && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, lineHeight: 1.5 }}>
          Chantier réalisé par nos équipes.
          {(initial.sousTraitantId || initial.montant || initial.debut) && initial.mode === MODE_INTERNE
            ? " Les informations de sous-traitance saisies auparavant sont conservées, mais ne servent pas tant que le chantier est interne."
            : ""}
        </div>
      )}

      {sousTraite && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={etiquette(T)} htmlFor="exec-sous-traitant">Sous-traitant</label>
            {lu?.erreur && <div style={{ color: "#e15a5a", fontSize: FONT.xs.size + 1, marginBottom: 6 }}>{lu.erreur}</div>}
            <select id="exec-sous-traitant" disabled={lectureSeule || !lu} value={b.sousTraitantId}
              onChange={(e) => setB((p) => ({ ...p, sousTraitantId: e.target.value }))} style={champ(T)}>
              <option value="">{!lu ? "Chargement…" : "— Non renseigné —"}</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
            </select>
            {!lectureSeule && (
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <input value={nouveauNom} onChange={(e) => { setNouveauNom(e.target.value); setExistant(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") creer(); }}
                  placeholder="Nouveau sous-traitant : son nom suffit" style={{ ...champ(T), flex: "1 1 220px", width: "auto" }}/>
                <button type="button" onClick={() => creer()} disabled={!nouveauNom.trim() || creation} style={{ ...bouton(false), opacity: !nouveauNom.trim() || creation ? 0.6 : 1 }}>
                  <Icon as={Plus} size={12}/> {creation ? "Création…" : "Créer"}
                </button>
              </div>
            )}
            {existant?.fournisseur && (
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={utiliserExistant} disabled={creation} style={bouton(true)}>
                  Choisir « {existant.fournisseur.nom} »
                </button>
                {existant.par === "proche" && (
                  <button type="button" onClick={() => creer(true)} disabled={creation} style={bouton(false)}>
                    Non, créer « {nouveauNom.trim()} »
                  </button>
                )}
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
            <div>
              <label style={etiquette(T)} htmlFor="exec-montant">Montant HT du contrat (facultatif)</label>
              <input id="exec-montant" inputMode="decimal" disabled={lectureSeule} value={b.montant}
                onChange={(e) => setB((p) => ({ ...p, montant: e.target.value }))} placeholder="Non renseigné" style={champ(T)}/>
            </div>
            <div>
              <label style={etiquette(T)} htmlFor="exec-debut">Début d'intervention prévu</label>
              <input id="exec-debut" type="date" disabled={lectureSeule} value={b.debut}
                onChange={(e) => setB((p) => ({ ...p, debut: e.target.value }))} style={champ(T)}/>
            </div>
            <div>
              <label style={etiquette(T)} htmlFor="exec-fin">Fin d'intervention prévue</label>
              <input id="exec-fin" type="date" disabled={lectureSeule} value={b.fin}
                onChange={(e) => setB((p) => ({ ...p, fin: e.target.value }))} style={champ(T)}/>
            </div>
          </div>
        </div>
      )}

      {message && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8, marginTop: 10, padding: "6px 12px", borderRadius: RADIUS.md,
          background: message.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(225,90,90,0.10)",
          color: message.type === "ok" ? "#22c55e" : "#e15a5a", fontSize: FONT.xs.size + 1, fontWeight: 600,
        }}>
          <Icon as={message.type === "ok" ? Check : AlertTriangle} size={12}/>
          {message.texte}
        </div>
      )}

      {!lectureSeule && modifie && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
          <button type="button" onClick={() => { setB(initial); setMessage(null); }} disabled={saving} style={bouton(false)}>Annuler</button>
          <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
            <Icon as={Check} size={12}/> {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      )}

      {/* Consignes : seulement pour un chantier déjà enregistré comme sous-traité. */}
      {initial.mode === MODE_SOUS_TRAITE && sousTraite && (
        <ConsignesSousTraitant chantier={chantier} onEnregistrer={onEnregistrer} T={T} bouton={bouton}/>
      )}
    </div>
  );
}
