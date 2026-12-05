// MenuOngletsHorizontal — menu horizontal d'onglets commun à la page Opération
// et (plus tard) à la fiche chantier (projet refonte-page-operation-fiche-chantier).
//
//   <MenuOngletsHorizontal T={T} acc={acc} actif={onglet} onChange={setOnglet}
//     onglets={[{ id: "tableau-de-bord", label: "Tableau de bord", icone: Gauge }, …]}
//     ariaLabel="Sections de l'opération"/>
//
// - onglet actif : texte et soulignement à la couleur d'accent (acc) ;
// - sur téléphone : la barre défile horizontalement, sans déborder de l'écran,
//   et l'onglet actif est ramené dans la zone visible ;
// - accessibilité : role="tablist" / role="tab", aria-selected, flèches gauche /
//   droite, Début / Fin pour passer d'un onglet à l'autre au clavier.
import React, { useEffect, useRef } from "react";
import { FONT } from "../constants";
import { Icon } from "../ui";

export default function MenuOngletsHorizontal({ T, acc, onglets = [], actif, onChange, ariaLabel = "Sections", style }) {
  const refs = useRef({});
  const liste = useRef(null);

  // Onglet actif ramené dans la zone visible de la barre (défilante sur
  // téléphone). Défilement horizontal de la barre seulement : la page, elle,
  // ne bouge pas.
  useEffect(() => {
    const el = refs.current[actif];
    const box = liste.current;
    if (!el || !box) return;
    const gauche = el.offsetLeft - box.offsetLeft;
    const droite = gauche + el.offsetWidth;
    if (gauche < box.scrollLeft) box.scrollLeft = Math.max(0, gauche - 12);
    else if (droite > box.scrollLeft + box.clientWidth) box.scrollLeft = droite - box.clientWidth + 12;
  }, [actif]);

  const choisir = (id) => {
    if (id !== actif) onChange?.(id);
    refs.current[id]?.focus();
  };

  const auClavier = (e, i) => {
    let cible = null;
    if (e.key === "ArrowRight") cible = onglets[(i + 1) % onglets.length];
    else if (e.key === "ArrowLeft") cible = onglets[(i - 1 + onglets.length) % onglets.length];
    else if (e.key === "Home") cible = onglets[0];
    else if (e.key === "End") cible = onglets[onglets.length - 1];
    if (!cible) return;
    e.preventDefault();
    choisir(cible.id);
  };

  return (
    <div className="moh-barre" style={{ position: "relative", borderBottom: `1px solid ${T.border}`, marginBottom: 16, maxWidth: "100%", ...style }}>
      <style>{`
        .moh-liste { scrollbar-width: thin; }
        .moh-liste::-webkit-scrollbar { height: 4px; }
        .moh-liste::-webkit-scrollbar-thumb { background: rgba(128,128,128,0.35); border-radius: 4px; }
        .moh-onglet:hover { color: ${T.text} !important; }
        .moh-onglet:focus-visible { outline: 2px solid ${acc.accent}; outline-offset: -2px; border-radius: 6px; }
      `}</style>
      <div role="tablist" aria-label={ariaLabel} className="moh-liste" ref={liste}
        style={{ display: "flex", gap: 4, overflowX: "auto", overflowY: "hidden", WebkitOverflowScrolling: "touch", minWidth: 0 }}>
        {onglets.map((o, i) => {
          const estActif = o.id === actif;
          return (
            <button key={o.id} type="button" role="tab" id={`onglet-${o.id}`}
              ref={(el) => { refs.current[o.id] = el; }}
              aria-selected={estActif} tabIndex={estActif ? 0 : -1}
              onClick={() => choisir(o.id)} onKeyDown={(e) => auClavier(e, i)}
              className="moh-onglet"
              style={{
                display: "inline-flex", alignItems: "center", gap: 7, flexShrink: 0, whiteSpace: "nowrap",
                padding: "10px 14px", background: "transparent",
                border: "none", borderBottom: `3px solid ${estActif ? acc.accent : "transparent"}`,
                color: estActif ? T.text : T.textSub,
                fontSize: FONT.sm.size + 1, fontWeight: estActif ? 800 : 600,
                cursor: "pointer", fontFamily: "inherit", transition: "color .12s, border-color .12s",
              }}>
              {o.icone && <Icon as={o.icone} size={15} style={{ color: estActif ? acc.accent : undefined }}/>}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
