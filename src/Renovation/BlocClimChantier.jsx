// src/Renovation/BlocClimChantier.jsx — case « Chantier clim — Profero
// Énergie » de la fiche chantier (projet Profero Énergie, tâche 1 ;
// docs/projets/profero-energie.md).
//
// Ce que fait le bloc : cocher / décocher la colonne chantiers.est_clim. Un
// chantier coché appartiendra à l'espace Profero Énergie (pose et mise en
// service de clim) : depuis la tâche 3, il quitte la liste de Rénovation et
// n'apparaît plus que dans l'espace Énergie (src/energieChantiers.mjs).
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

// ─── Fiche d'un chantier passé dans l'autre espace (tâche 3) ────────────────
// Cocher / décocher la case fait passer le chantier d'un espace à l'autre :
// il quitte la liste de l'espace ouvert. Au lieu d'une fiche vide, on dit où
// il est désormais suivi, avec un retour à la liste et, en cas d'erreur de
// case, un bouton qui le remet dans l'espace ouvert (même circuit
// d'enregistrement que la case). Textes : src/energieChantiers.mjs.
export function FicheHorsEspace({ texte, libelleRemettre = null, remettre = null, onRetourListe, T, acc }) {
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState(null);
  const surRemettre = async () => {
    if (!remettre || saving) return;
    setSaving(true);
    setErreur(null);
    const r = await remettre();
    setSaving(false);
    if (!r?.ok) setErreur("Enregistrement impossible : " + (r?.erreur || "erreur inconnue"));
  };
  const bouton = { padding: "9px 14px", borderRadius: 8, fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", minHeight: 40 };
  return (
    <div data-fiche-hors-espace style={{ flex: 1, minHeight: 0, overflowY: "auto", background: T?.bg, padding: "28px 20px" }}>
      <div role="status" style={{ maxWidth: 640, margin: "0 auto", background: T?.surface, border: `1px solid ${T?.border}`, borderRadius: 16, padding: "18px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, color: T?.text, marginBottom: 8 }}>
          <Icon as={Snowflake} size={16}/> Chantier suivi dans l'autre espace
        </div>
        <p style={{ fontSize: FONT.sm.size, color: T?.text, lineHeight: 1.5, margin: 0 }}>{texte}</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
          <button type="button" onClick={onRetourListe} style={{ ...bouton, background: acc?.accent || "#FFC200", color: "#111", border: "none" }}>
            Revenir à la liste des chantiers
          </button>
          {remettre && libelleRemettre && (
            <button type="button" onClick={surRemettre} disabled={saving} style={{ ...bouton, background: "transparent", color: T?.text, border: `1px solid ${T?.border}` }}>
              {saving ? "Enregistrement…" : libelleRemettre}
            </button>
          )}
        </div>
        {erreur && <div style={{ marginTop: 8, fontSize: FONT.xs.size + 1, fontWeight: 600, color: "#e15a5a" }}>{erreur}</div>}
      </div>
    </div>
  );
}
