// src/Renovation/BlocClimChantier.jsx — case « Chantier clim — Profero
// Énergie » de la fiche chantier (projet Profero Énergie, tâche 1 ;
// docs/projets/profero-energie.md).
//
// Ce que fait le bloc : cocher / décocher la colonne chantiers.est_clim. Un
// chantier coché appartiendra à l'espace Profero Énergie (pose et mise en
// service de clim). Cette tâche ne filtre encore aucune liste : la case est
// la seule chose qui change.
// Enregistrement : `onEnregistrer(champs)`, fourni par la fiche, par le
// circuit des chantiers (saveConfig("chantiers") → chantiersTables.mjs),
// comme les blocs Avenant et Exécution. Lecture seule quand la fiche ne
// permet pas d'enregistrer (onEnregistrer absent) — ce n'est pas un droit
// d'accès.
import React, { useEffect, useState } from "react";
import { Snowflake } from "lucide-react";
import { Icon } from "../ui";
import { FONT } from "../constants";

export const LIBELLE_CASE_CLIM = "Chantier clim — Profero Énergie";
export const AIDE_CASE_CLIM = "Le chantier sera suivi dans l'espace Profero Énergie (pose et mise en service de clim).";

export default function BlocClimChantier({ chantier, onEnregistrer = null, T, carte, titre }) {
  const lectureSeule = !onEnregistrer;
  const enBase = chantier?.est_clim === true;
  const [coche, setCoche] = useState(enBase);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);   // { type: "ok" | "err", texte }
  useEffect(() => { setCoche(enBase); setMessage(null); }, [chantier?.id, enBase]);

  const basculer = async (valeur) => {
    if (lectureSeule || saving) return;
    setCoche(valeur);
    setMessage(null);
    setSaving(true);
    const r = await onEnregistrer({ est_clim: valeur });
    setSaving(false);
    if (r?.ok) {
      setMessage({ type: "ok", texte: valeur ? "Enregistré : chantier clim (Profero Énergie)." : "Enregistré : ce n'est plus un chantier clim." });
    } else {
      setCoche(!valeur);
      setMessage({ type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") });
    }
  };

  return (
    <div style={carte} data-bloc-clim>
      <div style={titre}>
        <Icon as={Snowflake} size={13}/> Profero Énergie
      </div>
      <label htmlFor="chantier-est-clim" style={{ display: "flex", alignItems: "flex-start", gap: 8, cursor: lectureSeule ? "default" : "pointer" }}>
        <input id="chantier-est-clim" type="checkbox" checked={coche} disabled={lectureSeule || saving}
          onChange={(e) => basculer(e.target.checked)} style={{ marginTop: 2 }}/>
        <span>
          <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T?.text || "inherit" }}>{LIBELLE_CASE_CLIM}</span>
          <span style={{ display: "block", marginTop: 3, fontSize: FONT.xs.size + 1, color: T?.textMuted }}>{AIDE_CASE_CLIM}</span>
        </span>
      </label>
      {saving && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: T?.textMuted }}>Enregistrement…</div>
      )}
      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
      )}
    </div>
  );
}
