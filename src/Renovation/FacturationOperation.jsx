// FacturationOperation — onglet « Facturation » de la page Opération (projet
// refonte-page-operation-fiche-chantier, tâche 5).
//
// LECTURE SEULE. Pour chaque logement, les chiffres du bloc « Facturation
// client » de sa fiche chantier : marché HT, facturé, encaissé, reste à
// facturer, % facturé et prochaine échéance. Mêmes tables, mêmes filtres,
// mêmes fonctions (facturationOperation.mjs, qui enchaîne celles de la fiche).
// L'import de factures et l'échéancier se gèrent sur la fiche chantier.
//
// Total : somme des valeurs affichées, seulement quand chaque logement a la
// sienne ; sinon « Total incomplet » et les logements manquants sont nommés.
// Droits : l'onglet n'existe que pour ceux qui ouvrent les fiches chantier
// (même droit que la fiche, lu dans App.jsx). Aucune écriture.
//
// Tâche 10 (présentation, demande de François du 05/12/2026) : la lecture est
// sortie dans le hook useFacturationOperation, appelé UNE fois par la page
// Opération dès l'ouverture : le bandeau du haut affiche le même total
// (« Facturé », « reste à facturer », « incomplet ») sans attendre l'ouverture
// de cet onglet, et sans second calcul. Sur téléphone, une carte par logement
// au lieu du tableau large ; valeurs identiques (mêmes expressions).
import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabase";
import { FONT, RADIUS, loadPhases } from "../constants";
import { PHASES_DEFAUT } from "../phasesDefaut.mjs";
import { Icon } from "../ui";
import { CARD_SHADOW, MobileEmptyState } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { chargerCycleVie } from "./cycleVieDonnees.js";
import { ECHEANCIER_DEFAUT } from "./facturationClient";
import {
  facturationLogement, agregerFacturationOperation, lireReglageEcheancier, grouperParChantier,
  COLONNES_FACTURES_PROGBAT, COLONNES_REGLEMENTS_PROGBAT,
} from "./facturationOperation.js";
import { Receipt, ExternalLink, AlertTriangle } from "lucide-react";
import { ordonnerSelonBranches, brancheDe } from "./avenants.js";
import { NomEnBranche } from "./BrancheAvenant.jsx";

// Même présentation des montants que le bloc Facturation de la fiche.
// Exportée : le bandeau de la page Opération met en forme le même total avec.
export const eurFacturation = (n) => `${Math.round(parseFloat(n) || 0).toLocaleString("fr-FR")} €`;
const eur = eurFacturation;

// Règlements ProGBat : lus par paquets d'identifiants (URL raisonnable).
async function lireReglements(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 150) {
    const r = await supabase.from("chantier_factures_reglements")
      .select(COLONNES_REGLEMENTS_PROGBAT).in("facture_id", ids.slice(i, i + 150));
    if (r.error) return { data: null, error: r.error };
    out.push(...(r.data || []));
  }
  return { data: out, error: null };
}

// Chargement de tout ce que lit le bloc Facturation de la fiche, pour tous
// les logements d'un coup. Une lecture échouée n'est jamais lue comme « aucune
// facture » : elle rend le logement « illisible ».
async function chargerDonneesFacturation(ids) {
  const [cv, man, pg, cfg, phases] = await Promise.all([
    chargerCycleVie(ids),
    // source='manuel' : comme la fiche (les factures ProGBat ont leur bloc).
    supabase.from("chantier_factures_client")
      .select("*").in("chantier_id", ids).eq("source", "manuel")
      .order("date_facture", { ascending: true }),
    supabase.from("chantier_factures_client")
      .select(COLONNES_FACTURES_PROGBAT).in("chantier_id", ids).eq("source", "progbat")
      .order("date_facture", { ascending: true }),
    supabase.from("planning_config").select("value").eq("key", "echeancier_facturation").maybeSingle(),
    loadPhases().catch(() => null),
  ]);
  const erreurs = [];
  if (cv.erreur) erreurs.push(`cycle de vie : ${cv.erreur}`);
  if (man.error) erreurs.push(`factures : ${man.error.message}`);
  if (pg.error) erreurs.push(`factures ProGBat : ${pg.error.message}`);
  if (cfg.error) erreurs.push(`échéancier par défaut : ${cfg.error.message}`);
  let reglements = [];
  if (!pg.error && (pg.data || []).length) {
    const rr = await lireReglements(pg.data.map((f) => f.id));
    if (rr.error) erreurs.push(`règlements ProGBat : ${rr.error.message}`);
    else reglements = rr.data;
  }
  const reglage = lireReglageEcheancier(cfg.data?.value);
  return {
    erreur: erreurs.length ? erreurs.join(" ; ") : null,
    lignesCycleVie: grouperParChantier(cv.lignes || []),
    manuelles: grouperParChantier(man.data || []),
    progbat: grouperParChantier(pg.data || []),
    reglements,
    echeancierDefaut: reglage.echeancier || ECHEANCIER_DEFAUT,
    phaseIds: (Array.isArray(phases) && phases.length ? phases : PHASES_DEFAUT).map((p) => p.id),
  };
}

/**
 * Lecture + total de la facturation des logements (mêmes fonctions qu'avant).
 * actif = false : rien n'est lu (profil sans accès aux fiches chantier).
 * Renvoie { resultat (null = lecture en cours), erreur }.
 */
export function useFacturationOperation({ chantiersOp = [], tousPhasages = [], phasagesCharges = false, actif = true }) {
  const ids = actif ? chantiersOp.map((c) => c.id).join("|") : "";
  const [donnees, setDonnees] = useState({ cle: "", d: null, erreur: null });

  useEffect(() => {
    if (!ids) return undefined;
    let vivant = true;
    chargerDonneesFacturation(ids.split("|")).then((d) => {
      if (vivant) setDonnees({ cle: ids, d, erreur: d.erreur });
    }, (e) => {
      if (vivant) setDonnees({ cle: ids, d: null, erreur: e?.message || String(e) });
    });
    return () => { vivant = false; };
  }, [ids]);

  const pret = !!ids && phasagesCharges && donnees.cle === ids && (donnees.d || donnees.erreur);

  const resultat = useMemo(() => {
    if (!pret) return null;
    const d = donnees.d;
    const logements = chantiersOp.map((c) => {
      const factPg = d?.progbat?.[c.id] || [];
      const idsPg = new Set(factPg.map((f) => String(f.id)));
      return facturationLogement({
        chantier: c,
        phasages: tousPhasages,
        lignesCycleVie: d?.lignesCycleVie?.[c.id] || [],
        facturesManuelles: d?.manuelles?.[c.id] || [],
        facturesProgbat: factPg,
        reglementsProgbat: (d?.reglements || []).filter((r) => idsPg.has(String(r.facture_id))),
        echeancierDefaut: d?.echeancierDefaut || ECHEANCIER_DEFAUT,
        phaseIds: d?.phaseIds,
        erreur: donnees.erreur,
      });
    });
    return agregerFacturationOperation(logements);
  }, [pret, donnees, chantiersOp, tousPhasages]);

  return { resultat, erreur: pret ? donnees.erreur : null };
}

// facturation : { resultat, erreur } — sortie de useFacturationOperation,
// lue une seule fois par la page Opération.
// branches (projet avenants, tâche 3) : ordonnerEnBranches de la page ; les
// lignes s'affichent « chantier initial puis ses avenants ». Ordre et nom
// seulement : le total reste celui d'agregerFacturationOperation, calculé
// par useFacturationOperation sur la liste d'origine, avenants compris.
export default function FacturationOperation({ T, acc, facturation = null, onOpenChantier = null, branches = null }) {
  const border = T.border, text = T.text, textSub = T.textSub, textMuted = T.textMuted;
  const isMobile = useIsMobile();
  const resultat = facturation?.resultat || null;
  const donnees = { erreur: facturation?.erreur || null };
  const enBranches = (liste) => (branches ? ordonnerSelonBranches(liste, branches) : liste);
  const brancheLigne = (l) => (branches ? brancheDe(branches, l.id) : null);
  const nomLigne = (l) => <NomEnBranche branche={brancheLigne(l)} T={T}><span>{l.nom}</span></NomEnBranche>;
  const mentionTexte = (l) => { const b = brancheLigne(l); return b?.mention ? ` · ${b.mention}` : ""; };

  const carte = { background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px", marginBottom: 16 };
  const th = { textAlign: "right", padding: "8px 10px", fontWeight: 700, fontSize: FONT.xs.size, textTransform: "uppercase", letterSpacing: .6, color: textMuted, whiteSpace: "nowrap", borderBottom: `1px solid ${border}` };
  const td = { padding: "9px 10px", textAlign: "right", fontSize: FONT.sm.size, color: textSub, whiteSpace: "nowrap", borderBottom: `1px solid ${border}` };
  const lien = { background: "transparent", border: "none", padding: 0, color: acc.accent, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, textDecoration: "underline", display: "inline-flex", alignItems: "center", gap: 4 };

  const texteProchaine = (p) => {
    if (!p) return { txt: "—" };
    if (p.type === "a_emettre") return { fort: true, txt: `À émettre${p.nombre > 1 ? ` (${p.nombre})` : ""} : ${p.nom} · ${eur(p.montant)} HT` };
    if (p.type === "prevue") return { txt: `Prochaine : ${p.nom} · ${eur(p.montant)} HT, ${p.declencheur}` };
    if (p.type === "aucune") return { txt: "Toutes les échéances sont facturées" };
    return { txt: "Aucun échéancier" };
  };

  // Valeurs d'une ligne : UNE seule écriture, utilisée par le tableau
  // (ordinateur) et par les cartes (téléphone).
  const cellules = (l) => ({
    ref: <>{l.ref > 0 ? eur(l.ref) : "—"}{l.refSource === "saisi" && <div style={{ fontSize: FONT.xs.size, color: textMuted }}>saisi à la main</div>}</>,
    emis: eur(l.bandeau.emis),
    encaisse: eur(l.bandeau.encaisse),
    reste: eur(l.bandeau.resteAFacturer),
    resteCouleur: l.bandeau.resteAFacturer > 0 ? text : "#22c55e",
    pct: l.bandeau.pctEmis !== null && l.bandeau.pctEmis !== undefined ? `${l.bandeau.pctEmis} %` : <span title="Aucun montant de marché : pourcentage non calculable" style={{ color: "#f5a623" }}>marché absent</span>,
    prochaine: texteProchaine(l.prochaine),
  });
  const nonRattachees = (l) => l.progbat.nonRattachees > 0 && (
    <div style={{ fontSize: FONT.xs.size, color: "#f5a623", fontWeight: 600, whiteSpace: "normal", marginTop: 2 }}>
      {l.progbat.nonRattachees} facture{l.progbat.nonRattachees > 1 ? "s" : ""} ProGBat non rattachée{l.progbat.nonRattachees > 1 ? "s" : ""} à l'échéancier : non comptée{l.progbat.nonRattachees > 1 ? "s" : ""} dans le facturé
    </div>
  );
  const gererSurFiche = (l) => onOpenChantier && (
    <button type="button" style={lien} onClick={() => onOpenChantier(l.id, "facturation")} title="Ouvrir la fiche chantier sur son onglet Facturation">
      Gérer sur la fiche <Icon as={ExternalLink} size={11}/>
    </button>
  );
  const texteTotalIncomplet = resultat && !resultat.total && !resultat.aucunLogement
    ? `Total incomplet : pas de facturation lisible pour ${enBranches(resultat.incomplet).map((l) => `${l.nom}${mentionTexte(l)}`).join(", ")}. Le total n'est pas affiché tant que chaque logement n'a pas sa valeur.`
    : null;

  // ── Téléphone : une carte par logement, puis le total ──
  const ligneCarte = (libelle, valeur, couleur) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "4px 0", fontSize: FONT.sm.size }}>
      <span style={{ color: textMuted }}>{libelle}</span>
      <span style={{ fontWeight: 700, color: couleur || textSub, textAlign: "right" }}>{valeur}</span>
    </div>
  );
  const cartesTelephone = resultat && !resultat.aucunLogement && (
    <div data-facturation-cartes style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {enBranches(resultat.pris).map((l) => {
        const enTete = (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: FONT.sm.size + 1, fontWeight: 800, color: text }}>{nomLigne(l)}</div>
              {l.etat === "ok" && nonRattachees(l)}
            </div>
            {gererSurFiche(l)}
          </div>
        );
        if (l.etat !== "ok") {
          return (
            <div key={l.id} style={{ border: `1px solid ${border}`, borderLeft: "3px solid #f5a623", borderRadius: 12, padding: "10px 12px" }}>
              {enTete}
              <div style={{ fontSize: FONT.sm.size, color: "#f5a623", fontWeight: 600 }}>Facturation indisponible : {l.raison}</div>
            </div>
          );
        }
        const v = cellules(l);
        return (
          <div key={l.id} style={{ border: `1px solid ${border}`, borderRadius: 12, padding: "10px 12px" }}>
            {enTete}
            {ligneCarte("Marché HT", v.ref, text)}
            {ligneCarte("Facturé", v.emis, "#4db8ff")}
            {ligneCarte("Encaissé", v.encaisse, "#22c55e")}
            {ligneCarte("Reste à facturer", v.reste, v.resteCouleur)}
            {ligneCarte("% facturé", v.pct)}
            <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: v.prochaine.fort ? "#f5a623" : textSub, fontWeight: v.prochaine.fort ? 700 : 500 }}>{v.prochaine.txt}</div>
          </div>
        );
      })}
      {resultat.total ? (
        <div style={{ border: `1px solid ${border}`, borderRadius: 12, padding: "10px 12px", background: T.card }}>
          <div style={{ fontSize: FONT.sm.size + 1, fontWeight: 900, color: text, marginBottom: 4 }}>Total opération</div>
          {ligneCarte("Marché HT", eur(resultat.total.ref), text)}
          {ligneCarte("Facturé", eur(resultat.total.emis), "#4db8ff")}
          {ligneCarte("Encaissé", eur(resultat.total.encaisse), "#22c55e")}
          {ligneCarte("Reste à facturer", eur(resultat.total.resteAFacturer), text)}
          {resultat.total.aEmettre > 0 && (
            <div style={{ marginTop: 4, fontSize: FONT.xs.size + 1, color: "#f5a623", fontWeight: 700 }}>
              {resultat.total.aEmettre} échéance{resultat.total.aEmettre > 1 ? "s" : ""} à émettre
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: FONT.sm.size, color: "#f5a623", fontWeight: 700 }}>{texteTotalIncomplet}</div>
      )}
    </div>
  );

  return (
    <div style={carte}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: textMuted, flex: 1, minWidth: 200 }}>
          <Icon as={Receipt} size={13}/> Facturation client des logements
        </div>
      </div>
      <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginBottom: 12, lineHeight: 1.5 }}>
        Les chiffres du bloc « Facturation client » de chaque fiche chantier, en lecture seule (montants HT).
        L'import des factures et l'échéancier se gèrent sur la fiche : « Gérer sur la fiche ».
      </div>

      {!resultat ? (
        <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement de la facturation…</div>
      ) : (
        <>
          {donnees.erreur && (
            <div style={{ display: "flex", gap: 8, padding: "9px 12px", marginBottom: 12, borderRadius: RADIUS.md, background: "rgba(225,90,90,0.12)", border: "1px solid rgba(225,90,90,0.4)", fontSize: FONT.xs.size + 1, color: "#e15a5a", fontWeight: 600 }}>
              <Icon as={AlertTriangle} size={13} style={{ flexShrink: 0, marginTop: 1 }}/>
              Facturation illisible : {donnees.erreur}. Les montants ne sont pas affichés plutôt que d'afficher des zéros.
            </div>
          )}
          {resultat.aucunLogement ? (
            <MobileEmptyState T={T} icon={Receipt} title="Pas de facturation à suivre"
              hint="Aucun logement en exploitation : pas de facturation à suivre."/>
          ) : isMobile ? cartesTelephone : (
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                <thead>
                  <tr>
                    <th style={{ ...th, textAlign: "left" }}>Logement</th>
                    <th style={th} title="Marché HT de la fiche : somme des ouvrages du phasage, ou montant saisi à la main">Marché HT</th>
                    <th style={th}>Facturé</th>
                    <th style={th}>Encaissé</th>
                    <th style={th}>Reste à facturer</th>
                    <th style={th}>% facturé</th>
                    <th style={{ ...th, textAlign: "left" }}>Échéance</th>
                    <th style={th}></th>
                  </tr>
                </thead>
                <tbody>
                  {enBranches(resultat.pris).map((l) => {
                    if (l.etat !== "ok") {
                      return (
                        <tr key={l.id}>
                          <td style={{ ...td, textAlign: "left", color: text, fontWeight: 700, ...(brancheLigne(l)?.niveau === 1 ? { paddingLeft: 18 } : {}) }}>{nomLigne(l)}</td>
                          <td colSpan={6} style={{ ...td, textAlign: "left", color: "#f5a623", fontWeight: 600, whiteSpace: "normal" }}>Facturation indisponible : {l.raison}</td>
                          <td style={td}>{gererSurFiche(l)}</td>
                        </tr>
                      );
                    }
                    const v = cellules(l);
                    return (
                      <tr key={l.id}>
                        <td style={{ ...td, textAlign: "left", color: text, fontWeight: 700, ...(brancheLigne(l)?.niveau === 1 ? { paddingLeft: 18 } : {}) }}>
                          {nomLigne(l)}
                          {nonRattachees(l)}
                        </td>
                        <td style={td}>{v.ref}</td>
                        <td style={{ ...td, color: "#4db8ff", fontWeight: 700 }}>{v.emis}</td>
                        <td style={{ ...td, color: "#22c55e", fontWeight: 700 }}>{v.encaisse}</td>
                        <td style={{ ...td, color: v.resteCouleur, fontWeight: 700 }}>{v.reste}</td>
                        <td style={td}>{v.pct}</td>
                        <td style={{ ...td, textAlign: "left", whiteSpace: "normal", minWidth: 200, color: v.prochaine.fort ? "#f5a623" : textSub, fontWeight: v.prochaine.fort ? 700 : 500 }}>{v.prochaine.txt}</td>
                        <td style={td}>{gererSurFiche(l)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  {resultat.total ? (
                    <tr>
                      <td style={{ ...td, textAlign: "left", color: text, fontWeight: 900, borderBottom: "none" }}>Total opération</td>
                      <td style={{ ...td, color: text, fontWeight: 900, borderBottom: "none" }}>{eur(resultat.total.ref)}</td>
                      <td style={{ ...td, color: "#4db8ff", fontWeight: 900, borderBottom: "none" }}>{eur(resultat.total.emis)}</td>
                      <td style={{ ...td, color: "#22c55e", fontWeight: 900, borderBottom: "none" }}>{eur(resultat.total.encaisse)}</td>
                      <td style={{ ...td, color: text, fontWeight: 900, borderBottom: "none" }}>{eur(resultat.total.resteAFacturer)}</td>
                      <td style={{ ...td, borderBottom: "none" }} title="Un pourcentage ne s'additionne pas : voir chaque logement">—</td>
                      <td style={{ ...td, textAlign: "left", borderBottom: "none", color: resultat.total.aEmettre > 0 ? "#f5a623" : textMuted, fontWeight: 700 }}>
                        {resultat.total.aEmettre > 0 ? `${resultat.total.aEmettre} échéance${resultat.total.aEmettre > 1 ? "s" : ""} à émettre` : ""}
                      </td>
                      <td style={{ ...td, borderBottom: "none" }}></td>
                    </tr>
                  ) : (
                    <tr>
                      <td colSpan={8} style={{ ...td, textAlign: "left", color: "#f5a623", fontWeight: 700, whiteSpace: "normal", borderBottom: "none" }}>
                        {texteTotalIncomplet}
                      </td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          )}
          {resultat.exclus.length > 0 && (
            <div style={{ marginTop: 12, fontSize: FONT.xs.size + 1, color: textMuted }}>
              Hors facturation : {enBranches(resultat.exclus).map((l) => `${l.nom}${mentionTexte(l)} (${l.raison})`).join(" · ")}
            </div>
          )}
        </>
      )}
    </div>
  );
}
