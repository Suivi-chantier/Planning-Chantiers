// src/Invest/opportunites/CreerOpportunite.jsx — création d'une opportunité
// investisseur depuis la fiche d'un bien (tâche 7) : choix de la simulation et
// de la stratégie, récapitulatif des données reprises (avec leur nature), saisie
// du titre / accroche / secteur public et des postes manquants.
// La logique est dans sourceOpportunite.mjs ; l'écriture dans
// enregistrerOpportunite.js ; ici, uniquement l'affichage.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import {
  STRATEGIES_CHOIX, NATURES_LIBELLES, simulationsDuBien, simulationParDefaut, construireSource,
  verifierSecteurPublic, preparerEnregistrement, INVITE_REDACTION,
} from "./sourceOpportunite.js";
import { lotsOuLoyersManquants, MESSAGE_LOTS_MANQUANTS, LIBELLE_OUVRIR_SIMULATEUR } from "./repriseSource.js";
import { enregistrerOpportunite } from "./enregistrerOpportunite.js";
import { libelleStatut, libelleStrategie, texteEuros, textePourcentage } from "./listeOpportunites.js";

const ROUGE = "#dc2626", ORANGE = "#d97706", BLEU = "#3f6fd1", VERT = "#16a34a";
const COULEUR_NATURE = { reel: VERT, estime: BLEU, calcule: "#7c5cd6", a_confirmer: ROUGE };

function PastilleNature({ nature }) {
  const c = COULEUR_NATURE[nature] || ROUGE;
  return <span style={{ fontSize: 10.5, fontWeight: 800, color: c, background: `${c}18`, borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap" }}>{NATURES_LIBELLES[nature] || NATURES_LIBELLES.a_confirmer}</span>;
}

function texteValeur(l) {
  if (l.valeur === null || l.valeur === undefined) return null;
  if (l.unite === "faiOuNet") return l.valeur ? "Prix frais d'agence inclus (FAI)" : "Prix net vendeur";
  if (l.unite === "pct") return textePourcentage(l.valeur);
  if (l.unite === "ratio") return textePourcentage(l.valeur * 100);
  if (l.unite === "nombre") return String(l.valeur);
  return texteEuros(l.valeur);
}

const labelSt = (T) => ({ fontSize: 11, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 5 });

export default function CreerOpportunite({ bien, profil, T, onClose, onCree, onOuvrirSimulateur = null }) {
  const simulations = useMemo(() => simulationsDuBien(bien), [bien]);
  const [simId, setSimId] = useState(() => simulationParDefaut(simulations)?.id || "");
  const [strategie, setStrategie] = useState("locatif");
  const [saisies, setSaisies] = useState({});
  const [titre, setTitre] = useState("");
  const [accroche, setAccroche] = useState("");
  const [secteur, setSecteur] = useState(bien?.ville || "");
  const [enCours, setEnCours] = useState(false);
  const [erreurs, setErreurs] = useState([]);

  useEffect(() => { setSaisies({}); }, [simId, strategie]);

  const simulation = simulations.find((s) => s.id === simId) || null;
  const source = useMemo(() => (simulation ? construireSource({ bien, simulation, strategie, saisies }) : null), [bien, simulation, strategie, saisies]);
  const secteurOk = verifierSecteurPublic(secteur, bien);

  const creer = async () => {
    setErreurs([]);
    const prep = preparerEnregistrement({ bien, simulation, strategie, saisies, titre, accroche, secteurPublic: secteur, consultantId: profil?.id });
    if (!prep.ok) { setErreurs(prep.erreurs); return; }
    setEnCours(true);
    const r = await enregistrerOpportunite(supabase, prep);
    setEnCours(false);
    if (!r.ok) { setErreurs([`Création impossible : ${r.erreur}`]); return; }
    onCree?.(r);
  };

  const champ = { width: "100%", textAlign: "left" };
  const manquantsParCle = new Set((source?.manquants || []).map((m) => m.cle));

  return (
    <div className="inv-fenetre-fond" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 300, overflowY: "auto", padding: "24px 12px" }}>
      <div className="inv-fenetre" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, padding: "22px 24px", width: "100%", maxWidth: 860 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 8 }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: T.text }}>Créer une opportunité investisseur</div>
          <button className="inv-btn inv-btn-out inv-btn-sm" onClick={onClose}>Fermer</button>
        </div>

        {!simulations.length ? (
          <div style={{ fontSize: 14, color: T.textSub, lineHeight: 1.6 }}>
            Ce bien n'a aucune simulation enregistrée. Ouvrez l'onglet Simulateur, enregistrez une simulation, puis revenez créer l'opportunité : aucun chiffre n'est inventé.
          </div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 16 }}>
              <div>
                <label style={labelSt(T)}>Simulation source</label>
                <select className="inv-sel" style={{ width: "100%" }} value={simId} onChange={(e) => setSimId(e.target.value)}>
                  {simulations.map((s) => <option key={s.id} value={s.id}>{s.nom}{s.active ? " (active)" : ""}</option>)}
                </select>
              </div>
              <div>
                <label style={labelSt(T)}>Stratégie</label>
                <select className="inv-sel" style={{ width: "100%" }} value={strategie} onChange={(e) => setStrategie(e.target.value)}>
                  {STRATEGIES_CHOIX.map((s) => <option key={s.id} value={s.id}>{s.libelle}</option>)}
                </select>
              </div>
            </div>

            {source && lotsOuLoyersManquants(source.donnees) && (
              <div role="alert" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14 }}>
                <div style={{ fontSize: 13, color: T.text }}><b style={{ color: ORANGE }}>Logements ou loyers manquants.</b> {MESSAGE_LOTS_MANQUANTS} Vous pouvez créer l'opportunité maintenant, mais elle ne pourra pas être validée tant qu'ils ne sont pas saisis.</div>
                {onOuvrirSimulateur && <button className="inv-btn inv-btn-gold inv-btn-sm" style={{ marginTop: 8 }} onClick={() => onOuvrirSimulateur(simId)}>{LIBELLE_OUVRIR_SIMULATEUR}</button>}
              </div>
            )}

            <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 8 }}>Données reprises du bien et de la simulation</div>
            <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, marginBottom: 6 }}>
              {[
                ["Ville", source.donnees.bien.ville], ["Code postal", source.donnees.bien.code_postal],
                ["Nombre de lots (simulation)", source.donnees.bien.nb_lots],
                              ].map(([lib, d]) => (
                <div key={lib} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 12px", borderBottom: `1px solid ${T.border}`, alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: T.textSub, flexShrink: 0 }}>{lib}</span>
                  <span style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: d.valeur == null ? ROUGE : T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 360 }}>
                      {d.valeur == null ? "à compléter" : String(d.valeur)}
                    </span>
                    <PastilleNature nature={d.nature} />
                  </span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 12px", borderBottom: `1px solid ${T.border}`, alignItems: "center" }}>
                <span style={{ fontSize: 13, color: T.textSub, flexShrink: 0 }}>Description, points forts, risques</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: ORANGE }}>{INVITE_REDACTION} (les textes du Simulateur ne sont pas repris)</span>
              </div>
              {source.recapitulatif.map((l) => {
                const t = texteValeur(l);
                return (
                  <div key={l.cle + l.origine} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 12px", borderBottom: `1px solid ${T.border}`, alignItems: "center" }}>
                    <span style={{ fontSize: 13, color: T.textSub }}>{l.libelle}</span>
                    <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: t == null ? ROUGE : T.text }}>{t == null ? "à compléter" : t}</span>
                      <PastilleNature nature={t == null ? "a_confirmer" : l.nature} />
                    </span>
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 16 }}>
              Réel : donnée du bien ou prix affiché. Estimé : hypothèse de la simulation ou saisie. Calculé : résultat du moteur de calcul. À compléter : donnée absente, jamais remplacée par un zéro.
            </div>

            <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 4 }}>Compléter les postes manquants</div>
            <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 10 }}>Laissez vide si vous ne savez pas encore ; saisissez 0 s'il n'y en a vraiment pas.</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 18 }}>
              {source.postes.map((p) => (
                <div key={p.cle}>
                  <label style={{ ...labelSt(T), color: manquantsParCle.has(p.cle) ? ROUGE : T.textMuted, textTransform: "none", letterSpacing: 0, fontSize: 12 }}>{p.libelle}</label>
                  {p.type === "faiOuNet" ? (
                    <select className="inv-sel" style={{ width: "100%" }} value={saisies.prixFAI || ""} onChange={(e) => setSaisies((s) => ({ ...s, prixFAI: e.target.value }))}>
                      <option value="">Non précisé (à compléter)</option>
                      <option value="fai">Oui, prix FAI</option>
                      <option value="net">Non, prix net vendeur</option>
                    </select>
                  ) : (
                    <input className="inv-inp" inputMode="decimal" style={champ} value={saisies[p.cle] ?? ""} placeholder="à compléter"
                      onChange={(e) => setSaisies((s) => ({ ...s, [p.cle]: e.target.value }))} />
                  )}
                </div>
              ))}
            </div>

            <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 8 }}>Présentation commerciale</div>
            <div style={{ display: "grid", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={labelSt(T)}>Titre commercial</label>
                <input className="inv-inp" style={champ} value={titre} onChange={(e) => setTitre(e.target.value)} />
              </div>
              <div>
                <label style={labelSt(T)}>Accroche</label>
                <input className="inv-inp" style={champ} value={accroche} onChange={(e) => setAccroche(e.target.value)} />
              </div>
              <div>
                <label style={labelSt(T)}>Secteur public (ville ou quartier, jamais l'adresse)</label>
                <input className="inv-inp" style={champ} value={secteur} onChange={(e) => setSecteur(e.target.value)} />
                {!secteurOk.ok && secteur.trim() !== "" && <div style={{ fontSize: 12, color: ROUGE, marginTop: 4 }}>{secteurOk.raison}</div>}
              </div>
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 14 }}>
              L'opportunité est créée avec le statut « {libelleStatut("en_preparation")} », stratégie « {libelleStrategie(strategie)} », en version brouillon n°1. Rien n'est diffusé.
            </div>

            {erreurs.length > 0 && (
              <div style={{ border: `1px solid ${ROUGE}`, borderRadius: 8, padding: "8px 12px", marginBottom: 12, color: ROUGE, fontSize: 13 }}>
                {erreurs.map((e) => <div key={e}>{e}</div>)}
              </div>
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className="inv-btn inv-btn-out" onClick={onClose} disabled={enCours}>Annuler</button>
              <button className="inv-btn inv-btn-gold" onClick={creer} disabled={enCours}>{enCours ? "Création…" : "Créer l'opportunité"}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
