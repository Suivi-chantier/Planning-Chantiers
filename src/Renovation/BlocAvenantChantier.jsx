// src/Renovation/BlocAvenantChantier.jsx — réglage « Avenant de » de la fiche
// chantier (projet « Avenants rattachés à leur chantier initial », tâche 2 ;
// docs/projets/avenants-en-branche.md).
//
// Ce que fait le bloc : rattacher un chantier existant à un chantier initial
// de la même opération (il devient un avenant), ou le détacher (il redevient
// un devis classique). Quand le choix est impossible (chantier qui a déjà des
// avenants, opération sans autre chantier…), le réglage reste affiché et dit
// pourquoi. Règles : avenants.mjs (module pur) ; la base les impose aussi.
// Enregistrement : `onEnregistrer(champs)`, fourni par la fiche, par le
// circuit des chantiers (saveConfig("chantiers") → chantiersTables.mjs).
//
// Ce n'est pas un droit d'accès : le bloc est en lecture seule quand la fiche
// ne permet pas d'enregistrer (onEnregistrer absent), comme le bloc Exécution.
import React, { useEffect, useMemo, useState } from "react";
import { GitBranch, Check } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { reglageRattachement, controlerRattachement, ETATS_RATTACHEMENT } from "./avenants.js";
import { useChantiersAvecArchives } from "./CreationDepuisOperations.jsx";

export default function BlocAvenantChantier({ chantier, chantiers = [], onEnregistrer = null, T, acc, carte, titre }) {
  const lectureSeule = !onEnregistrer;
  // Liste complète (archivés compris) : un chantier initial archivé reste visible.
  const tousLus = useChantiersAvecArchives(chantiers);
  // La fiche a la version la plus récente du chantier réglé (écriture locale immédiate).
  const tous = useMemo(() => {
    const ids = new Set(chantiers.map((c) => c.id));
    return [...chantiers, ...tousLus.filter((c) => !ids.has(c.id))];
  }, [chantiers, tousLus]);
  const reglage = useMemo(() => reglageRattachement(chantier, tous), [chantier, tous]);
  const [valeur, setValeur] = useState(reglage.valeur);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);   // { type: "ok" | "err", texte }
  useEffect(() => { setValeur(reglage.valeur); setMessage(null); }, [chantier?.id, reglage.valeur]);

  const modifie = valeur !== reglage.valeur;
  const enregistrer = async () => {
    const refus = controlerRattachement(chantier, valeur, tous);
    if (refus) { setMessage({ type: "err", texte: refus }); return; }
    setSaving(true);
    const r = await onEnregistrer({ chantier_parent_id: valeur || "" });
    setSaving(false);
    setMessage(r?.ok
      ? { type: "ok", texte: valeur ? "Chantier rattaché : c'est maintenant un avenant." : "Chantier détaché : c'est maintenant un devis classique." }
      : { type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") });
  };

  const E = ETATS_RATTACHEMENT;
  const etatVisible = reglage.etat.etat !== E.DEVIS_CLASSIQUE && reglage.etat.etat !== E.AVENANT;
  // Le chantier initial actuel reste dans la liste même s'il n'est plus un candidat (archivé, introuvable…).
  const options = reglage.candidats.map((c) => ({ id: c.id, nom: c.nom }));
  if (reglage.valeur && !options.some((o) => o.id === reglage.valeur)) {
    options.unshift({ id: reglage.valeur, nom: reglage.etat.parent?.nom ? `${reglage.etat.parent.nom} (${reglage.etat.libelle})` : reglage.etat.libelle });
  }
  // Choisir un autre chantier initial n'est possible que si le réglage est modifiable ;
  // détacher un avenant l'est toujours.
  const selectDesactive = lectureSeule || (!reglage.modifiable && !reglage.valeur);

  const bouton = (actif) => ({
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: RADIUS.md,
    border: actif ? "none" : `1px solid ${T?.border}`, background: actif ? acc.accent : "transparent",
    color: actif ? acc.onAccent : T?.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
  });

  return (
    <div style={carte} data-bloc-avenant>
      <div style={titre}>
        <Icon as={GitBranch} size={13}/> Devis classique ou avenant
      </div>
      <label htmlFor="avenant-de" style={{ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 }}>Avenant de</label>
      <select id="avenant-de" value={valeur} disabled={selectDesactive} onChange={(e) => { setValeur(e.target.value); setMessage(null); }}
        style={{ width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
          background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit", fontSize: FONT.sm.size, cursor: selectDesactive ? "default" : "pointer" }}>
        <option value="">Aucun — devis classique</option>
        {options.map((o) => (
          <option key={o.id} value={o.id} disabled={!reglage.modifiable && o.id !== reglage.valeur}>{o.nom}</option>
        ))}
      </select>
      {etatVisible && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: "#f5a623" }}>{reglage.etat.libelle}</div>
      )}
      {reglage.raison && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: T?.textMuted }}>{reglage.raison}</div>
      )}
      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
      )}
      {!lectureSeule && modifie && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" onClick={() => { setValeur(reglage.valeur); setMessage(null); }} disabled={saving} style={bouton(false)}>Annuler</button>
          <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
            <Icon as={Check} size={12}/> {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      )}
    </div>
  );
}
