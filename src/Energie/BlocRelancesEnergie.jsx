// src/Energie/BlocRelancesEnergie.jsx — tableau « À faire » de l'espace
// Énergie, affiché en tête de la page Parc (projet Pôle Énergie, tâche 4.3).
//
// Relances du plan (contrôles d'étanchéité, fins de garantie, contrats à
// reconduire, entretiens à planifier, habilitations, étalonnages, coffre,
// interventions à valider), avec échéance et bouton vers la page où agir.
// Chaque rubrique n'est montrée que si l'utilisateur peut déjà ouvrir sa page
// (`pageAutorisee`, même règle que le menu) : le conducteur, qui ne voit que
// le Parc, ne voit que les relances du parc.
//
// Calculs : relancesEnergie.mjs (module pur, date du jour en paramètre).
// Lecture : relancesEnergieDonnees.js (seulement les sources autorisées).
import React, { useEffect, useMemo, useState } from "react";
import { BellRing, ChevronDown, ChevronRight, ArrowRight } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { relancesEnergie, compterRelances, texteSynthese, NIVEAUX, PAGE_PARC, PAGE_INTERVENTIONS, PAGE_CONTRATS, PAGE_HABILITATIONS, PAGE_COFFRE, PAGE_OUTILLAGE } from "./relancesEnergie.js";
import { chargerSourcesRelances } from "./relancesEnergieDonnees.js";

export const TITRE_BLOC_RELANCES = "À faire";
const PAGES_RUBRIQUES = [PAGE_INTERVENTIONS, PAGE_CONTRATS, PAGE_HABILITATIONS, PAGE_COFFRE, PAGE_OUTILLAGE];
const LIBELLE_PAGE = {
  [PAGE_PARC]: "Voir l'équipement", [PAGE_INTERVENTIONS]: "Interventions", [PAGE_CONTRATS]: "Contrats",
  [PAGE_HABILITATIONS]: "Habilitations", [PAGE_COFFRE]: "Coffre", [PAGE_OUTILLAGE]: "Matériel",
};

function Ligne({ r, T, onOuvrir }) {
  const n = NIVEAUX[r.niveau];
  return (
    <tr data-relance={r.categorie} data-niveau={r.niveau} style={{ borderBottom: `1px solid ${T?.border}` }}>
      <td style={{ padding: "6px", whiteSpace: "nowrap" }}>
        <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: n.color, border: `1px solid ${n.color}`, borderRadius: RADIUS.md, padding: "1px 6px" }}>{n.label}</span>
      </td>
      <td style={{ padding: "6px", whiteSpace: "nowrap" }}>{r.echeanceTexte || "—"}</td>
      <td style={{ padding: "6px" }}>
        <div style={{ fontWeight: 600 }}>{r.categorieLabel} · {r.objet}</div>
        <div style={{ fontSize: FONT.xs.size, color: T?.textSub }}>{r.texte}</div>
      </td>
      <td style={{ padding: "6px", whiteSpace: "nowrap" }}>
        {onOuvrir && (
          <button data-action="ouvrir-relance" onClick={() => onOuvrir(r)} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 9px", borderRadius: RADIUS.md,
            border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size }}>
            {LIBELLE_PAGE[r.page] || "Ouvrir"} <Icon as={ArrowRight} size={12} />
          </button>
        )}
      </td>
    </tr>
  );
}

function Tableau({ liste, T, onOuvrir, peutOuvrir }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size }}>
        <thead>
          <tr style={{ textAlign: "left", color: T?.textSub }}>
            {["État", "Échéance", "Relance", ""].map((h) => <th key={h} style={{ padding: "6px", borderBottom: `1px solid ${T?.border}`, fontWeight: 700 }}>{h}</th>)}
          </tr>
        </thead>
        <tbody>{liste.map((r) => <Ligne key={r.id} r={r} T={T} onOuvrir={peutOuvrir(r) ? onOuvrir : null} />)}</tbody>
      </table>
    </div>
  );
}

/**
 * `parc` / `interventions` : déjà lus par la page Parc (null = illisible ;
 * `chargement` vrai tant qu'ils ne sont pas lus).
 */
export default function BlocRelancesEnergie({ T, aujourdhui, parc, erreurParc = null, interventions, erreurInterventions = null, chargement = false,
  pageAutorisee = null, onOuvrirPage = null, onOuvrirEquipement = null, version = 0 }) {
  const [autres, setAutres] = useState(null); // { sources, erreurs } des autres pages
  const [ouvert, setOuvert] = useState(true);
  const [voirACompleter, setVoirACompleter] = useState(false);
  const peut = (p) => typeof pageAutorisee === "function" && !!pageAutorisee(p);
  const clePages = PAGES_RUBRIQUES.map((p) => (peut(p) ? "1" : "0")).join("");

  useEffect(() => {
    let actif = true;
    chargerSourcesRelances(pageAutorisee).then((r) => { if (actif) setAutres(r); });
    return () => { actif = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clePages, version]);

  const relances = useMemo(() => {
    if (chargement || !autres) return null;
    const pages = Object.fromEntries(PAGES_RUBRIQUES.map((p) => [p, peut(p)]));
    return relancesEnergie({
      aujourdhui, pages,
      sources: { parc, interventions, ...autres.sources },
      erreurs: { parc: erreurParc, interventions: erreurInterventions, ...autres.erreurs },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargement, autres, parc, interventions, aujourdhui, erreurParc, erreurInterventions, clePages]);

  const urgentes = (relances || []).filter((r) => r.niveau !== "a_completer");
  const aCompleter = (relances || []).filter((r) => r.niveau === "a_completer");
  const c = compterRelances(relances || []);
  const ouvrir = (r) => {
    if (r.page === PAGE_PARC) { if (r.equipementId && onOuvrirEquipement) onOuvrirEquipement(r.equipementId); return; }
    if (onOuvrirPage && peut(r.page)) onOuvrirPage(r.page);
  };
  const peutOuvrir = (r) => (r.page === PAGE_PARC ? !!(r.equipementId && onOuvrirEquipement) : !!(onOuvrirPage && peut(r.page)));
  const couleur = c.lecture_impossible || c.en_retard ? "#ef4444" : c.a_faire ? "#f59e0b" : T?.textSub;

  return (
    <section data-bloc="relances-energie" style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.lg || RADIUS.md, padding: "10px 14px", marginBottom: 16, background: T?.card }}>
      <button onClick={() => setOuvert(!ouvert)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", background: "transparent", border: "none",
        padding: 0, cursor: "pointer", color: T?.text, fontFamily: "inherit", textAlign: "left" }}>
        <Icon as={ouvert ? ChevronDown : ChevronRight} size={16} />
        <Icon as={BellRing} size={16} color={couleur} />
        <b style={{ fontSize: FONT.md?.size || 15 }}>{TITRE_BLOC_RELANCES}</b>
        <span style={{ fontSize: FONT.sm.size, color: couleur }}>{relances ? texteSynthese(relances) : "chargement des relances…"}</span>
      </button>
      {ouvert && relances && (
        <div style={{ marginTop: 8 }}>
          {urgentes.length > 0 && <Tableau liste={urgentes} T={T} onOuvrir={ouvrir} peutOuvrir={peutOuvrir} />}
          {aCompleter.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <button data-action="voir-a-completer" onClick={() => setVoirACompleter(!voirACompleter)} style={{ display: "inline-flex", alignItems: "center", gap: 6,
                background: "transparent", border: "none", padding: 0, cursor: "pointer", color: T?.textSub, fontFamily: "inherit", fontSize: FONT.sm.size }}>
                <Icon as={voirACompleter ? ChevronDown : ChevronRight} size={14} />
                {aCompleter.length} information{aCompleter.length > 1 ? "s" : ""} à compléter (échéance non calculable) — {voirACompleter ? "masquer" : "afficher"}
              </button>
              {voirACompleter && <Tableau liste={aCompleter} T={T} onOuvrir={ouvrir} peutOuvrir={peutOuvrir} />}
            </div>
          )}
          <p style={{ fontSize: FONT.xs.size, color: T?.textMuted, margin: "8px 0 0" }}>
            Délais : contrôle d'étanchéité annoncé 1 mois avant la date due ; entretien 1 mois avant la visite due (23 mois pour une visite tous les 2 ans) ;
            contrat 1 mois avant l'échéance ; attestation d'entretien au plus tard 15 jours après l'entretien ; fin de garantie 2 mois avant ; étalonnage 1 mois avant (11 mois pour un détecteur) ;
            attestations d'aptitude et de capacité 6 mois avant ; assurances et autres documents du coffre 60 jours avant.
          </p>
        </div>
      )}
    </section>
  );
}
