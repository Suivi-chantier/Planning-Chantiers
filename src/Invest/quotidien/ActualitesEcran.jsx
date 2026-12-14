// src/Invest/quotidien/ActualitesEcran.jsx — page « Actualités immobilières » de l'espace Invest (décision de Matthieu
// du 14/12/2026). AUCUN accès à la base ni à l'horloge : l'état est calculé par etatActualites() (./actualites.mjs) et
// arrive en props ; chargement dans Actualites.jsx. Téléphone d'abord : une colonne, cartes pleine largeur, liens
// larges ; sur ordinateur la colonne est simplement plafonnée en largeur.
//
// États distincts à l'écran (attribut data-actualites) : chargement, base_pas_a_jour, erreur, jamais, interrompu,
// en_cours, en_retard, aucune_nouveaute, actualites. Encart « Taux du mois » en tête des contenus (data-taux-du-mois)
// quand un élément de la rubrique taux existe, ou en erreur si sa lecture a échoué. Le panneau technique des administrateurs arrive en `panneauAdmin`
// (élément React ou null) : il n'est rendu que si l'écran parent l'a fourni (rôle administrateur Invest).
import React from "react";
import { TEXTES_ACTUALITES } from "./actualites.mjs";

const ROUGE = "#dc2626", ORANGE = "#d97706", BLEU = "#3f6fd1";
const COULEURS = { erreur: ROUGE, attention: ORANGE, info: BLEU };

export default function ActualitesEcran({ T, etat, panneauAdmin = null, onActualiser = null }) {
  const e = etat || { etat: "chargement", ton: "neutre", titre: TEXTES_ACTUALITES.titre, entete: [TEXTES_ACTUALITES.chargement], sections: [], nonLues: 0 };
  const couleur = COULEURS[e.ton];
  const carte = { background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 14px" };
  return (
    <div data-actualites={e.etat} style={{ padding: "16px 14px 40px", maxWidth: 820, margin: "0 auto", color: T.text, fontSize: 14, lineHeight: 1.5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 4, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: 0.3 }}>{e.titre || TEXTES_ACTUALITES.titre}</h1>
        {onActualiser && (
          <button type="button" onClick={onActualiser} disabled={e.etat === "chargement"}
            style={{ padding: "8px 14px", minHeight: 36, borderRadius: 8, border: `1px solid ${T.border}`, background: "transparent", color: T.text, cursor: "pointer", fontSize: 13 }}>
            Actualiser
          </button>
        )}
      </div>
      <div style={{ fontSize: 13, color: T.textSub || T.textMuted, marginBottom: 6 }}>{TEXTES_ACTUALITES.sousTitre}</div>
      <div data-actualites-avertissement style={{ fontSize: 12.5, color: T.textMuted, fontStyle: "italic", marginBottom: 14 }}>{TEXTES_ACTUALITES.avertissement}</div>

      <div role={e.ton === "erreur" ? "alert" : "status"} data-actualites-ton={e.ton}
        style={{ ...carte, marginBottom: 16, borderLeft: `4px solid ${couleur || T.border}`, background: couleur ? `${couleur}14` : (T.surface || T.card) }}>
        {e.entete.map((l, i) => <div key={i} style={{ color: i === 0 && couleur ? couleur : T.text, fontWeight: i === 0 && couleur ? 700 : 400, marginTop: i ? 4 : 0 }}>{l}</div>)}
      </div>

      {e.taux && (
        <section data-taux-du-mois={e.taux.erreur ? "erreur" : "valeur"} role={e.taux.erreur ? "alert" : undefined}
          style={{ ...carte, marginBottom: 20, borderLeft: `4px solid ${e.taux.erreur ? ROUGE : (T.accent || BLEU)}` }}>
          <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: e.taux.erreur ? ROUGE : (T.accent || BLEU), margin: "0 0 8px" }}>{TEXTES_ACTUALITES.tauxTitre}</h2>
          {e.taux.erreur ? <div style={{ color: ROUGE }}>{e.taux.erreur}</div> : (
            <>
              <a href={e.taux.lien} target="_blank" rel="noopener noreferrer"
                style={{ color: T.text, fontWeight: 700, textDecoration: "none", display: "block", fontSize: 16 }}>
                {e.taux.titre} <span aria-hidden style={{ color: T.accent || BLEU }}>↗</span>
              </a>
              {e.taux.resume && <div style={{ color: T.textSub || T.textMuted, fontSize: 13.5, marginTop: 4 }}>{e.taux.resume}</div>}
              <div style={{ color: T.textMuted, fontSize: 12, marginTop: 6, display: "flex", flexWrap: "wrap", gap: "4px 10px" }}>
                <span data-taux-mention>{e.taux.mention}</span>
                <a href={e.taux.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.accent || BLEU }}>Lire à la source</a>
              </div>
            </>
          )}
        </section>
      )}

      {e.sections.map((s) => (
        <section key={s.titre} style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: T.accent || BLEU, margin: "0 0 10px" }}>{s.titre}</h2>
          {s.groupes.map((g) => (
            <div key={g.rubrique} data-rubrique={g.rubrique} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{g.libelle}</div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {g.elements.map((el, i) => (
                  <li key={`${el.lien}-${i}`} style={carte}>
                    <a href={el.lien} target="_blank" rel="noopener noreferrer"
                      style={{ color: T.text, fontWeight: 700, textDecoration: "none", display: "block", fontSize: 15 }}>
                      {el.titre} <span aria-hidden style={{ color: T.accent || BLEU }}>↗</span>
                    </a>
                    {el.resume && <div style={{ color: T.textSub || T.textMuted, fontSize: 13.5, marginTop: 4 }}>{el.resume}</div>}
                    <div style={{ color: T.textMuted, fontSize: 12, marginTop: 6, display: "flex", flexWrap: "wrap", gap: "4px 10px", alignItems: "center" }}>
                      <span>{el.source}</span>
                      <span>{el.date ? `Publié le ${el.date}` : TEXTES_ACTUALITES.dateInconnue}</span>
                      {el.weekEnd && <span data-week-end style={{ padding: "1px 8px", borderRadius: 10, border: `1px solid ${T.accent || BLEU}`, color: T.accent || BLEU, fontWeight: 700 }}>{TEXTES_ACTUALITES.weekEnd}</span>}
                      <a href={el.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.accent || BLEU }}>Lire à la source</a>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      {panneauAdmin && (
        <details data-panneau-admin style={{ ...carte, marginTop: 24 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14, minHeight: 28 }}>{TEXTES_ACTUALITES.panneauAdmin}</summary>
          <div style={{ marginTop: 12 }}>{panneauAdmin}</div>
        </details>
      )}
    </div>
  );
}
