// src/Invest/quotidien/CollecteQuotidienEcran.jsx — page « Actualités immobilières », panneau des administrateurs : état de la collecte des
// sources du quotidien immobilier (tâche 15 du projet portail-client-invest). AUCUN accès à la base ni à l'horloge :
// l'état est calculé par etatCollecteBureau() (./quotidienCollecte.mjs) et arrive en props ; chargement dans
// CollecteQuotidien.jsx. Ce fichier n'importe que React (rendu seul possible : aperçus et contrôle).
//
// États distincts à l'écran : chargement ; erreur de lecture (rouge, jamais « pas d'actualité ») ; base pas à jour ;
// jamais tourné ; passage en cours / interrompu / ancien ; et pour chaque source : nouveaux éléments (bleu), « source
// lue, rien de nouveau » (discret), SOURCE INDISPONIBLE avec le motif (rouge), NON CONFIGURÉE avec la clé manquante
// (orange), pas lue au dernier passage (orange), jamais collectée.
import React from "react";

export const ROUGE = "#dc2626", ORANGE = "#d97706", BLEU = "#3f6fd1";
const COULEURS = { erreur: ROUGE, attention: ORANGE, info: BLEU };

export default function CollecteQuotidienEcran({ T, etat }) {
  const e = etat || { etat: "chargement", ton: "neutre", titre: "Quotidien immobilier — collecte des sources", entete: [], sources: [], elements: [] };
  const couleur = COULEURS[e.ton];
  return (
    <div data-collecte-quotidien={e.etat} style={{ fontSize: 13, lineHeight: 1.5, color: T.text }}>
      <div role={e.ton === "erreur" ? "alert" : "status"} data-collecte-ton={e.ton}
        style={{ borderRadius: 8, padding: couleur ? "8px 12px" : 0, marginBottom: 12,
          border: couleur ? `1px solid ${couleur}` : "none", borderLeft: couleur ? `4px solid ${couleur}` : "none",
          background: couleur ? `${couleur}14` : "transparent" }}>
        {e.entete.map((l, i) => <div key={i} style={{ color: i === 0 && couleur ? couleur : T.text, fontWeight: i === 0 && couleur ? 700 : 400 }}>{l}</div>)}
      </div>
      {e.sources.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 16px" }}>
          {e.sources.map((s) => {
            const c = COULEURS[s.ton];
            return (
              <li key={s.id} data-source={s.id} data-source-etat={s.etat}
                style={{ padding: "8px 10px", marginBottom: 6, borderRadius: 8, borderLeft: `4px solid ${c || T.border || "#e5e7eb"}`,
                  background: c ? `${c}10` : (T.surface || "#fff") }}>
                <div style={{ fontWeight: 700 }}>{s.nom}</div>
                <div style={{ color: c || T.textMuted, fontWeight: c === ROUGE ? 700 : 400 }}>{s.ligne}</div>
                {s.quand && <div style={{ color: T.textMuted, fontSize: 12 }}>Dernière lecture : {s.quand}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {e.elements.length > 0 && (
        <div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Derniers éléments collectés (matière des brouillons, jamais publiés tels quels)</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {e.elements.map((el, i) => (
              <li key={i} style={{ marginBottom: 4 }}>
                <a href={el.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.accent || BLEU }}>{el.titre}</a>
                <span style={{ color: T.textMuted, fontSize: 12 }}> — {el.source}, {el.date}{el.weekEnd ? " (récapitulatif du week-end)" : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
