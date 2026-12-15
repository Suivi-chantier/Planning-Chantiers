// src/Invest/opportunites/Opportunites.jsx — page « Opportunités » (tâche 6) :
// liste des opportunités investisseurs en cartes ou en tableau, avec filtres.
// Lecture seule. La logique (chiffres, filtres, tri, libellés) est dans
// listeOpportunites.mjs ; ici, uniquement l'affichage et la lecture en base.
import React, { useEffect, useMemo, useState, useCallback } from "react";
import { supabase } from "../../supabase";
import { useIsMobile } from "../../hooks";
import { Carte, Pastille, Vide, Discret, Chiffre, dateCourte, ROUGE, ORANGE, BLEU, VERT, GRIS } from "../crm/ui";
import DetailOpportunite from "./DetailOpportunite";
import ReglagesModeles from "./supports/ReglagesModeles.jsx";
import { estAdmin } from "./transitions.js";
import { MENTION_PROJECTION } from "./natureVisuel.js";
import { chargerLignesOpportunites } from "./listeSupabase.js";
import TableauBordOpportunites from "./TableauBordOpportunites.jsx";
import {
  STATUTS, STRATEGIES, A_CONFIRMER, NON_DISPONIBLE, libelleStatut, libelleStrategie,
  filtresVides, filtrerOpportunites, filtresActifs, trierOpportunites, villesDisponibles,
  texteEuros, textePourcentage, texteCashflow, texteInteresses, texteDemandes,
} from "./listeOpportunites.js";
import { NAV } from "../_shared";

const OR = "#d6a84c", VIOLET = "#7c5cd6";
const TONS = { gris: GRIS, bleu: BLEU, orange: ORANGE, vert: VERT, or: OR, violet: VIOLET, rouge: ROUGE };
const CLE_VUE = "invest_opportunites_vue";

function lireVue() { try { const v = localStorage.getItem(CLE_VUE); return v === "tableau" ? "tableau" : "cartes"; } catch { return "cartes"; } }
function ecrireVue(v) { try { localStorage.setItem(CLE_VUE, v); } catch { /* mémorisation facultative */ } }

const PastilleStatut = ({ statut }) => <Pastille couleur={TONS[STATUTS[statut]?.ton] || GRIS}>{libelleStatut(statut)}</Pastille>;

// Valeur chiffrée : « à confirmer » en italique discret, jamais un faux chiffre.
function Valeur({ T, texte, manquant }) {
  return manquant
    ? <span style={{ fontStyle: "italic", color: T.textMuted, fontWeight: 700, fontSize: 13 }}>{A_CONFIRMER}</span>
    : <span>{texte}</span>;
}

function Visuel({ T, ligne }) {
  const [casse, setCasse] = useState(false);
  if (ligne.photo && !casse) {
    const img = <img src={ligne.photo} alt="" loading="lazy" onError={() => setCasse(true)} style={{ width: "100%", height: 130, objectFit: "cover", display: "block", borderRadius: "14px 14px 0 0" }} />;
    if (!ligne.photoProjection) return img;
    // Tâche P2b réseaux : visuel de projection en photo principale → mention incrustée sur la vignette.
    return (
      <div data-nature="projection" style={{ position: "relative" }}>
        {img}
        <b style={{ position: "absolute", right: 6, bottom: 6, maxWidth: "calc(100% - 12px)", background: "rgba(7,20,38,.84)", color: "#fff", fontSize: 11, fontWeight: 600, lineHeight: 1.2, padding: "3px 7px", borderRadius: 5, border: "1px solid rgba(214,168,76,.75)", pointerEvents: "none" }}>{MENTION_PROJECTION}</b>
      </div>
    );
  }
  return (
    <div aria-hidden style={{ height: 130, borderRadius: "14px 14px 0 0", display: "flex", alignItems: "center", justifyContent: "center",
      background: "linear-gradient(135deg,#0b1d3a,#13294d)", color: OR, fontWeight: 900, letterSpacing: 2, fontSize: 13 }}>
      {libelleStrategie(ligne.strategie).toUpperCase()}
    </div>
  );
}

function CarteOpportunite({ T, l, onOuvrir }) {
  return (
    <Carte T={T} style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column" }} onClick={() => onOuvrir(l.id)}>
      <Visuel T={T} ligne={l} />
      <div style={{ padding: "14px 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: T.accent, letterSpacing: .5 }}>{l.reference}</div>
            <div style={{ fontSize: 16, fontWeight: 900, color: T.text, marginTop: 2 }}>
              {l.ville ? `${l.ville}${l.codePostal ? ` (${l.codePostal})` : ""}` : "Ville non renseignée"}
            </div>
          </div>
          <PastilleStatut statut={l.statut} />
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Pastille couleur={OR}>{libelleStrategie(l.strategie)}</Pastille>
          {l.aActualiser && <Pastille couleur={ORANGE} titre="Le bien a changé depuis la dernière version validée">À actualiser</Pastille>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 }}>
          <Chiffre T={T} libelle="Investissement" valeur={<Valeur T={T} texte={texteEuros(l.investissement)} manquant={l.investissement == null} />} />
          <Chiffre T={T} libelle={l.rentabiliteLibelle} valeur={<Valeur T={T} texte={textePourcentage(l.rentabilite)} manquant={l.rentabilite == null} />} />
          <Chiffre T={T} libelle="Cash-flow" valeur={<Valeur T={T} texte={texteCashflow(l.cashflow)} manquant={l.cashflow == null} />} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", borderTop: `1px solid ${T.rowBorder}`, paddingTop: 10 }}>
          <Discret T={T}>{l.consultant || "Consultant non attribué"}</Discret>
          <Discret T={T}>Maj {dateCourte(l.majLe) || NON_DISPONIBLE} · Intéressés {texteInteresses(l.nbInteresses)} · Demandes à traiter {texteDemandes(l.nbDemandes)}</Discret>
        </div>
      </div>
    </Carte>
  );
}

const COLONNES = [
  ["reference", "Référence"], ["ville", "Ville"], ["strategie", "Stratégie"], ["investissement", "Investissement"],
  ["rentabilite", "Rentabilité / marge"], ["cashflow", "Cash-flow"], ["statut", "Statut"], ["consultant", "Consultant"],
  ["majLe", "Mise à jour"], ["nbInteresses", "Intéressés"], ["nbDemandes", "Demandes à traiter"],
];

function Tableau({ T, lignes, tri, onTri, onOuvrir }) {
  const th = { textAlign: "left", padding: "10px 12px", fontSize: 12, fontWeight: 800, color: T.textSub, whiteSpace: "nowrap", cursor: "pointer", userSelect: "none", borderBottom: `1px solid ${T.border}` };
  const td = { padding: "10px 12px", fontSize: 13.5, color: T.text, whiteSpace: "nowrap", borderBottom: `1px solid ${T.rowBorder}` };
  return (
    <div style={{ overflowX: "auto", background: T.surface || T.card, borderRadius: 14, boxShadow: T.shadowSm }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 960 }}>
        <thead><tr>
          {COLONNES.map(([cle, lib]) => (
            <th key={cle} style={th} onClick={() => onTri(cle)} aria-sort={tri.colonne === cle ? (tri.sens === "asc" ? "ascending" : "descending") : "none"}>
              {lib}{tri.colonne === cle ? (tri.sens === "asc" ? " ▲" : " ▼") : ""}
            </th>
          ))}
        </tr></thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.id} style={{ cursor: "pointer" }} onClick={() => onOuvrir(l.id)}>
              <td style={{ ...td, fontWeight: 800, color: T.accent }}>{l.reference}</td>
              <td style={td}>{l.ville || NON_DISPONIBLE}</td>
              <td style={td}>{libelleStrategie(l.strategie)}</td>
              <td style={td}><Valeur T={T} texte={texteEuros(l.investissement)} manquant={l.investissement == null} /></td>
              <td style={td}><Valeur T={T} texte={textePourcentage(l.rentabilite)} manquant={l.rentabilite == null} /></td>
              <td style={td}><Valeur T={T} texte={texteCashflow(l.cashflow)} manquant={l.cashflow == null} /></td>
              <td style={td}><PastilleStatut statut={l.statut} /></td>
              <td style={td}>{l.consultant || NON_DISPONIBLE}</td>
              <td style={td}>{dateCourte(l.majLe) || NON_DISPONIBLE}</td>
              <td style={td}>{texteInteresses(l.nbInteresses)}</td>
              <td style={td}>{texteDemandes(l.nbDemandes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Opportunites({ T, profil, onNavigate = null }) {
  const mobile = useIsMobile();
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [consultants, setConsultants] = useState([]);
  const [vue, setVue] = useState(lireVue);
  const [filtres, setFiltres] = useState(filtresVides);
  const [tri, setTri] = useState({ colonne: "majLe", sens: "desc" });
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [ouverte, setOuverte] = useState(null);
  const [reglagesOuverts, setReglagesOuverts] = useState(false);
  const [onglet, setOnglet] = useState("liste");

  const charger = useCallback(async () => {
    setErreur("");
    const r = await chargerLignesOpportunites(supabase);
    if (r.erreur) { setErreur(r.erreur); setLignes([]); return; }
    setLignes(r.lignes);
    setConsultants(r.consultants);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const choisirVue = (v) => { setVue(v); ecrireVue(v); };
  const surTri = (colonne) => setTri((t) => (t.colonne === colonne ? { colonne, sens: t.sens === "asc" ? "desc" : "asc" } : { colonne, sens: "asc" }));
  const maj = (patch) => setFiltres((f) => ({ ...f, ...patch }));
  const basculeStatut = (s) => setFiltres((f) => ({ ...f, statuts: f.statuts.includes(s) ? f.statuts.filter((x) => x !== s) : [...f.statuts, s] }));

  const visibles = useMemo(() => trierOpportunites(filtrerOpportunites(lignes || [], filtres), tri.colonne, tri.sens), [lignes, filtres, tri]);
  const villes = useMemo(() => villesDisponibles(lignes || []), [lignes]);
  const nbFiltres = filtresActifs(filtres);

  const champ = { background: T.input, border: `1px solid ${T.inputBorder}`, color: T.text, borderRadius: 8, padding: "8px 10px", fontSize: 13.5, minWidth: 0, width: "100%", boxSizing: "border-box" };
  const Etiquette = ({ t, children }) => <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 700, color: T.textSub, minWidth: 0 }}>{t}{children}</label>;
  const bouton = (actif) => ({ border: `1px solid ${actif ? T.accent : T.border}`, background: actif ? T.accentBg : "transparent", color: actif ? T.accent : T.textSub, borderRadius: 8, padding: "7px 14px", fontWeight: 800, fontSize: 13, cursor: "pointer" });

  const vraimentVide = lignes && lignes.length === 0 && !erreur;

  return (
    <div style={{ padding: mobile ? "16px 16px 40px" : "28px 32px 48px", maxWidth: 1400, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: T.text }}>Opportunités investisseurs</h2>
          <Discret T={T} style={{ marginTop: 4 }}>
            {onglet !== "liste" ? "Tableau de bord commercial" : lignes ? `${visibles.length} opportunité${visibles.length > 1 ? "s" : ""} affichée${visibles.length > 1 ? "s" : ""} sur ${lignes.length}` : "Chargement…"}
          </Discret>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        {estAdmin(profil?.role) && <button style={bouton(reglagesOuverts)} aria-pressed={reglagesOuverts} onClick={() => setReglagesOuverts((o) => !o)}>Réglages des modèles</button>}
        {onglet === "liste" && <div role="group" aria-label="Affichage" style={{ display: "flex", gap: 6 }}>
          <button style={bouton(vue === "cartes")} aria-pressed={vue === "cartes"} onClick={() => choisirVue("cartes")}>Cartes</button>
          <button style={bouton(vue === "tableau")} aria-pressed={vue === "tableau"} onClick={() => choisirVue("tableau")}>Tableau</button>
        </div>}
        </div>
      </div>
      {reglagesOuverts && estAdmin(profil?.role) && <ReglagesModeles T={T} onClose={() => setReglagesOuverts(false)} />}

      <div role="tablist" aria-label="Sections" style={{ display: "flex", gap: 6, marginBottom: 16 }}>
        <button role="tab" aria-selected={onglet === "liste"} style={bouton(onglet === "liste")} onClick={() => setOnglet("liste")}>Opportunités</button>
        <button role="tab" aria-selected={onglet === "tableau_bord"} style={bouton(onglet === "tableau_bord")} onClick={() => setOnglet("tableau_bord")}>Tableau de bord</button>
      </div>
      {onglet === "tableau_bord" && <TableauBordOpportunites T={T} />}

      {onglet === "liste" && erreur && <div role="alert" style={{ color: ROUGE, fontWeight: 700, fontSize: 13.5, marginBottom: 14 }}>Impossible de lire les opportunités : {erreur}</div>}

      {onglet !== "liste" ? null : vraimentVide ? (
        <Vide T={T} titre="Aucune opportunité pour l'instant" texte="Créez-en une depuis la fiche d'un bien." />
      ) : lignes && (
        <>
          <div style={{ marginBottom: 16 }}>
            {mobile && (
              <button style={{ ...bouton(nbFiltres > 0), marginBottom: 10 }} onClick={() => setFiltresOuverts((o) => !o)}>
                Filtres{nbFiltres ? ` (${nbFiltres})` : ""} {filtresOuverts ? "▲" : "▼"}
              </button>
            )}
            {(!mobile || filtresOuverts) && (
              <Carte T={T}>
                <div style={{ display: "grid", gridTemplateColumns: mobile ? "1fr 1fr" : "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
                  <Etiquette t="Ville">
                    <input list="opp-villes" value={filtres.ville} onChange={(e) => maj({ ville: e.target.value })} placeholder="Toutes" style={champ} />
                    <datalist id="opp-villes">{villes.map((v) => <option key={v} value={v} />)}</datalist>
                  </Etiquette>
                  <Etiquette t="Investissement mini (€)"><input inputMode="numeric" value={filtres.budgetMin} onChange={(e) => maj({ budgetMin: e.target.value })} placeholder="0" style={champ} /></Etiquette>
                  <Etiquette t="Investissement maxi (€)"><input inputMode="numeric" value={filtres.budgetMax} onChange={(e) => maj({ budgetMax: e.target.value })} placeholder="Sans limite" style={champ} /></Etiquette>
                  <Etiquette t="Stratégie">
                    <select value={filtres.strategie} onChange={(e) => maj({ strategie: e.target.value })} style={champ}>
                      <option value="">Toutes</option>
                      {Object.entries(STRATEGIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Etiquette>
                  <Etiquette t="Rentabilité mini (%)"><input inputMode="decimal" value={filtres.rentabiliteMin} onChange={(e) => maj({ rentabiliteMin: e.target.value })} placeholder="Aucune" style={champ} /></Etiquette>
                  <Etiquette t="Consultant">
                    <select value={filtres.consultant} onChange={(e) => maj({ consultant: e.target.value })} style={champ}>
                      <option value="">Tous</option>
                      <option value="_aucun">Non attribué</option>
                      {consultants.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                    </select>
                  </Etiquette>
                </div>
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: T.textSub, marginBottom: 6 }}>Statut (l'archivée est masquée par défaut)</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {Object.keys(STATUTS).map((s) => (
                      <button key={s} aria-pressed={filtres.statuts.includes(s)} onClick={() => basculeStatut(s)} style={{ ...bouton(filtres.statuts.includes(s)), padding: "4px 10px", fontSize: 12 }}>{libelleStatut(s)}</button>
                    ))}
                    {nbFiltres > 0 && <button onClick={() => setFiltres(filtresVides())} style={{ border: 0, background: "none", color: T.accent, fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}>Réinitialiser</button>}
                  </div>
                </div>
              </Carte>
            )}
          </div>

          {visibles.length === 0 ? (
            <Vide T={T} titre="Aucune opportunité ne correspond aux filtres" texte="Les chiffres « à confirmer » ne passent pas un filtre de budget ou de rentabilité." />
          ) : vue === "tableau" ? (
            <Tableau T={T} lignes={visibles} tri={tri} onTri={surTri} onOuvrir={setOuverte} />
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16 }}>
              {visibles.map((l) => <CarteOpportunite key={l.id} T={T} l={l} onOuvrir={setOuverte} />)}
            </div>
          )}
          <Discret T={T} style={{ marginTop: 14 }}>
            Les chiffres viennent de la dernière version validée. Rentabilités, marges et cash-flows sont des estimations prévisionnelles non garanties.
          </Discret>
        </>
      )}
      {ouverte && <DetailOpportunite id={ouverte} profil={profil} T={T} onClose={() => setOuverte(null)} onChange={charger}
        onOuvrirSimulateur={onNavigate ? (bienId, simId) => onNavigate("biens", { ...NAV.ficheBien(bienId), onglet: "simulateur", simulationId: simId }) : null} />}
    </div>
  );
}
