import React from "react";

// Guide ouvrages : embarque le HTML statique servi par Vite depuis /public.
// Le guide a son propre design papier autonome, indépendant du thème de l'appli.
// L'iframe le rend tel quel sans avoir à le réécrire en React.
function PageGuideOuvrages({ T }) {
  return (
    // Hauteur = zone visible de l'onglet (cadre flex de l'application), pas
    // l'écran entier : avec `calc(100vh)` le bas du guide passait sous la
    // barre du haut / du bas, sur ordinateur comme sur téléphone (12/12/2026).
    <div className="guide-ouvrages-page" style={{
      width: "100%",
      flex: 1,
      minWidth: 0,
      minHeight: 0,
      alignSelf: "stretch",
      background: T?.surface || "#fff",
      display: "flex",
      flexDirection: "column",
    }}>
      <iframe
        src="/referentiel-chantier-profero.html"
        title="Guide ouvrages — Référentiel chantier"
        style={{
          flex: 1,
          width: "100%",
          border: "none",
          background: "#efe9dd",
        }}
      />
    </div>
  );
}

export default PageGuideOuvrages;
