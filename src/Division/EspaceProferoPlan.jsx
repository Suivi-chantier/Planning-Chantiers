// ─────────────────────────────────────────────────────────────────────────────
// Coquille de l'espace « Profero Plan » (décision de François du 10/12/2026) :
// un espace du portail du groupe, comme Profero Invest, ouvert aux rôles du
// bureau (ROLES_PROFERO_PLAN de src/constants.js ; jamais aux ouvriers).
//
// Rendue par App.jsx (authState « plan »), chargée à la demande avec tout le
// code de src/Division/. Elle fournit à la page (ecrans/PagePlanV2) ce que le
// menu de Rénovation lui donnait : le thème (clair / sombre, même réglage que
// Rénovation), la liste des opérations non archivées (lue ici par la fonction
// de chargement de Rénovation, jamais modifiée ; depuis le 16/12/2026 une étude
// se rattache à une opération ou à un bien, plus à un chantier), le rôle (pour
// l'assistant IA) et les couleurs de l'espace. En-tête : logo Profero Plan,
// nom de l'utilisateur, « Portail » (retour au choix de l'espace) et
// « Déconnexion ».
// Téléphone (tâche 10a du projet design) : la feuille de style de l'écran
// étroit (ecrans/telephone.mjs, cibles tactiles de 44 px) est posée ici.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { LayoutGrid, LogOut, Sun, Moon } from "lucide-react";
import { THEMES, LOGO_PLAN_H, LOGO_PLAN_V, BRANCHE_PLAN, getBranchAccent } from "../constants";
import { Icon } from "../ui";
import { chargerOperations } from "../Renovation/chantiersDonnees";
import PagePlanV2 from "./ecrans/PagePlanV2.jsx";
import { cssTelephone } from "./ecrans/telephone.js";

const ROLE_LABELS = { admin: "Administrateur", conducteur: "Conducteur de travaux", commercial: "Commercial", comptable: "Comptable", charge_affaires: "Chargé d'affaires" };

/**
 * Couleurs de l'espace selon le thème (gris Profero Plan, comme le logo) :
 * gris clair (#C4C9D0) sur fond sombre, gris foncé (#4B5563) pour le texte
 * sur fond clair. Le liseré d'en-tête garde le gris principal (#5F6670).
 */
export function accentProferoPlan(theme) {
  const base = getBranchAccent(BRANCHE_PLAN);
  return { ...base, accent: theme === "light" ? base.accentDark : base.accentLight, principal: base.accent };
}

export default function EspaceProferoPlan({ user, profil, onRetourPortail, onLogout }) {
  // Même réglage de thème que Rénovation (clé « theme ») : un seul choix pour l'utilisateur.
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("theme") || "dark"; } catch { return "dark"; } });
  const T = THEMES[theme] || THEMES.dark;
  const acc = useMemo(() => accentProferoPlan(theme), [theme]);
  const [operations, setOperations] = useState({ charge: false, liste: [] });

  useEffect(() => {
    let actif = true;
    // Opérations non archivées : même fonction de chargement que les pages de Rénovation.
    chargerOperations()
      .then((liste) => { if (actif) setOperations({ charge: true, liste: liste || [] }); })
      .catch(() => { if (actif) setOperations({ charge: true, liste: [] }); });
    return () => { actif = false; };
  }, []);

  const basculerTheme = () => {
    const n = theme === "dark" ? "light" : "dark";
    setTheme(n);
    try { localStorage.setItem("theme", n); } catch { /* réglage non mémorisé */ }
  };

  const bouton = {
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", minHeight: 36, borderRadius: 8,
    border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, fontSize: 13, fontWeight: 600,
    cursor: "pointer", fontFamily: "inherit",
  };

  return (
    <div data-espace-profero-plan style={{ height: "100vh", display: "flex", flexDirection: "column", background: T.bg, color: T.text, fontFamily: "'Barlow Condensed','Arial Narrow',sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@400;600;700;800&display=swap');
        *, *::before, *::after { box-sizing: border-box; }
        body { margin: 0; }
        .pp-logo-v { display: none; }
        @media (max-width: 640px) {
          .pp-logo-h { display: none !important; }
          .pp-logo-v { display: block !important; }
          .pp-texte-bouton, .pp-utilisateur { display: none !important; }
          .pp-entete { padding: 10px 12px !important; }
        }
        ${cssTelephone()}
      `}</style>
      <header className="pp-entete" style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 20px", background: T.surface, borderBottom: `1px solid ${T.border}`, borderTop: `3px solid ${acc.principal}` }}>
        <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
          <img className="pp-logo-h" src={LOGO_PLAN_H} alt="Profero Plan" style={{ height: 38, objectFit: "contain", objectPosition: "left" }}/>
          <img className="pp-logo-v" src={LOGO_PLAN_V} alt="Profero Plan" style={{ height: 34, objectFit: "contain" }}/>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div className="pp-utilisateur" style={{ textAlign: "right", marginRight: 6 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{profil?.nom || user?.email}</div>
            <div style={{ fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase", color: acc.accent }}>{ROLE_LABELS[profil?.role] || profil?.role}</div>
          </div>
          <button onClick={basculerTheme} title={theme === "dark" ? "Mode clair" : "Mode sombre"} style={{ ...bouton, padding: "7px 9px" }}>
            <Icon as={theme === "dark" ? Sun : Moon} size={15}/>
          </button>
          {onRetourPortail && (
            <button data-profero-plan-portail onClick={onRetourPortail} title="Retour au portail" style={{ ...bouton, borderColor: acc.border, color: acc.accent }}>
              <Icon as={LayoutGrid} size={15}/><span className="pp-texte-bouton">Portail</span>
            </button>
          )}
          <button onClick={onLogout} title="Se déconnecter" style={{ ...bouton, borderColor: "rgba(224,92,92,0.3)", color: "#e05c5c" }}>
            <Icon as={LogOut} size={15}/><span className="pp-texte-bouton">Déconnexion</span>
          </button>
        </div>
      </header>
      <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {operations.charge
          ? <PagePlanV2 T={T} branch={BRANCHE_PLAN} acc={acc} operations={operations.liste} role={profil?.role || null}/>
          : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: T.textMuted, fontSize: 13, letterSpacing: 2 }}>CHARGEMENT DES OPÉRATIONS…</div>}
      </main>
    </div>
  );
}
