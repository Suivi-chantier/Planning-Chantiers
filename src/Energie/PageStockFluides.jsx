// src/Energie/PageStockFluides.jsx — page « Stock fluides » de l'espace
// Profero Énergie (projet Pôle Énergie, tâche 3.4).
//
// Une ligne par bouteille de fluide frigorigène (fluide, n°, fournisseur,
// neuve ou de récupération, état, kg restant calculé depuis les pesées) ;
// stock par fluide ; historique des mouvements de chaque bouteille (sorties
// vers un chantier / un équipement du parc / une intervention, retours pesés,
// pesées de contrôle, retour au fournisseur) avec les kg sortis de chaque
// sortie et, quand une intervention est rattachée, les kg qu'elle déclare.
// Une pesée manquante donne « non calculable », jamais 0. Aucune suppression.
//
// Page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs) : jamais
// affichée dans Rénovation. Calculs : stockBouteilles.mjs ; lecture /
// écriture : stockBouteillesDonnees.js.
//
// Tâche 3.5 : section « Registre annuel des fluides » (BlocRegistreFluides.jsx,
// calcul registreFluides.mjs), ouverte par le bouton « Registre annuel ».
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Cylinder, Plus, AlertTriangle, Pencil, ArrowRightLeft, BookOpen } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import {
  TYPES_BOUTEILLE, TYPES_MOUVEMENT, syntheseStock, filtrerBilans, mouvementsPossibles, libelleTypeBouteille, libelleTypeMouvement,
  bouteilleVide, depuisLigneBouteille, erreursBouteille, avertissementsBouteille,
  mouvementVide, erreursMouvement, avertissementsMouvement,
} from "./stockBouteilles.js";
import { FLUIDES_PROPOSES, dateFr, nombreFr, lireNombre } from "./parcEquipements.js";
import { libelleEquipement, libelleTypeIntervention } from "./interventions.js";
import { chargerBouteilles, chargerMouvements, creerBouteille, enregistrerBouteille, creerMouvement } from "./stockBouteillesDonnees.js";
import { chargerEquipements } from "./parcEquipementsDonnees.js";
import { chargerInterventions } from "./interventionsDonnees.js";
import { dateDuJour } from "../Renovation/dateDuJour.js";
import BlocRegistreFluides from "./BlocRegistreFluides.jsx";

export const TITRE_PAGE_STOCK_FLUIDES = "Stock fluides";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 };
const bouton = (T) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: RADIUS.md,
  border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size });
const COULEUR_ETAT = { en_stock: "#16a34a", sortie: "#2563eb", rendue: "#94a3b8" };
const kgFr = (v) => (lireNombre(v) === null ? "non pesé" : `${nombreFr(lireNombre(v))} kg`);

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

export default function PageStockFluides({ T, profil = null, chantiers = [] }) {
  const acc = getBranchAccent("energie");
  const aujourdhui = dateDuJour();
  const auteur = profil?.nom || profil?.email || null;
  const peutEcrire = !!profil && String(profil.role || "").toLowerCase() !== "ouvrier";
  const [bouteilles, setBouteilles] = useState(null);
  const [mouvements, setMouvements] = useState(null);
  const [erreurs, setErreurs] = useState([]);
  const [equipements, setEquipements] = useState([]);
  const [interventions, setInterventions] = useState([]);
  const [filtres, setFiltres] = useState({ fluide: "", recherche: "", inclureRendues: false });
  const [ouverte, setOuverte] = useState(null);       // id de la bouteille dépliée
  const [edition, setEdition] = useState(null);       // { id|null, updatedAt, saisie }
  const [mouvement, setMouvement] = useState(null);   // { bouteilleId, saisie }
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [registre, setRegistre] = useState(false);   // section « Registre annuel » ouverte

  const recharger = useCallback(async () => {
    const [b, m, e, i] = await Promise.all([chargerBouteilles(), chargerMouvements(), chargerEquipements(), chargerInterventions()]);
    setBouteilles(b.liste); setMouvements(m.liste);
    setEquipements(e.liste || []); setInterventions(i.liste || []);
    setErreurs([
      b.erreur && `Bouteilles illisibles (${b.erreur}) : la liste n'est pas vide, elle n'a pas pu être lue.`,
      m.erreur && `Mouvements illisibles (${m.erreur}) : aucun bilan ne peut être calculé.`,
      e.erreur && `Parc illisible (${e.erreur}) : les équipements ne peuvent pas être nommés.`,
      i.erreur && `Interventions illisibles (${i.erreur}) : les kg déclarés ne peuvent pas être rapprochés.`,
    ].filter(Boolean));
  }, []);
  useEffect(() => { recharger(); }, [recharger]);

  // Sans mouvements lisibles, aucun bilan n'est affiché (jamais un bilan calculé sur une liste vide par erreur).
  const synthese = useMemo(() => (bouteilles && mouvements ? syntheseStock(bouteilles, mouvements, { interventions }) : null), [bouteilles, mouvements, interventions]);
  const visibles = useMemo(() => filtrerBilans(synthese?.bilans || [], filtres), [synthese, filtres]);
  const nomChantier = (id) => (chantiers || []).find((c) => String(c.id) === String(id))?.nom || id;
  const equipement = (id) => equipements.find((x) => String(x.id) === String(id)) || null;
  const intervention = (id) => interventions.find((x) => String(x.id) === String(id)) || null;

  const enregistrerB = async () => {
    const e = erreursBouteille(edition.saisie);
    if (e.length) { setMessage({ type: "erreur", texte: `À corriger avant d'enregistrer : ${e.join(" ; ")}.` }); return; }
    setSaving(true);
    const r = edition.id
      ? await enregistrerBouteille(edition.id, edition.saisie, { updatedAt: edition.updatedAt, auteur })
      : await creerBouteille(edition.saisie, auteur);
    setSaving(false);
    if (r.erreur) { setMessage({ type: "erreur", texte: `Non enregistré : ${r.erreur}` }); return; }
    setMessage({ type: "ok", texte: "Bouteille enregistrée." });
    setEdition(null);
    recharger();
  };
  const enregistrerM = async () => {
    const e = erreursMouvement(mouvement.saisie);
    if (e.length) { setMessage({ type: "erreur", texte: `À corriger avant d'enregistrer : ${e.join(" ; ")}.` }); return; }
    setSaving(true);
    const r = await creerMouvement(mouvement.bouteilleId, mouvement.saisie, auteur);
    setSaving(false);
    if (r.erreur) { setMessage({ type: "erreur", texte: `Non enregistré : ${r.erreur}` }); return; }
    setMessage({ type: "ok", texte: "Mouvement enregistré." });
    setMouvement(null);
    recharger();
  };

  const sb = edition?.saisie;
  const sm = mouvement?.saisie;
  const majB = (p) => setEdition((x) => ({ ...x, saisie: { ...x.saisie, ...p } }));
  const majM = (p) => setMouvement((x) => ({ ...x, saisie: { ...x.saisie, ...p } }));
  const interventionsProposees = sm?.equipement_id ? interventions.filter((i) => String(i.equipement_id) === String(sm.equipement_id)) : interventions;

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", color: T?.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Icon as={Cylinder} size={22} color={acc.accent} />
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{TITRE_PAGE_STOCK_FLUIDES}</h1>
      </div>
      <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 16px" }}>
        Chaque bouteille de fluide frigorigène, neuve ou de récupération, avec ses sorties vers les chantiers, ses retours pesés et son retour au fournisseur.
        Le kg restant est calculé depuis la dernière pesée moins la tare : sans pesée, il est « non calculable », jamais supposé.
      </p>

      {erreurs.map((t) => (
        <p key={t} style={{ color: "#ef4444", display: "flex", gap: 6, alignItems: "center", fontSize: FONT.sm.size }}>
          <Icon as={AlertTriangle} size={16} color="#ef4444" /> {t}
        </p>
      ))}
      {message && <p style={{ color: message.type === "ok" ? "#16a34a" : "#ef4444", fontSize: FONT.sm.size }}>{message.texte}</p>}

      {synthese && synthese.parFluide.length > 0 && (
        <div data-stock-par-fluide style={{ fontSize: FONT.sm.size, marginBottom: 14, padding: "8px 12px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}` }}>
          <b>Fluide en stock (bouteilles non rendues, y compris sorties)</b>
          {synthese.parFluide.map((c) => <div key={c.fluide} style={{ color: c.nonCalculables ? "#b45309" : undefined }}>{c.texte}</div>)}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", marginBottom: 14 }}>
        <div style={{ minWidth: 160 }}>
          <Champ label="Fluide" T={T}>
            <select data-filtre="fluide" value={filtres.fluide} onChange={(e) => setFiltres({ ...filtres, fluide: e.target.value })} style={champ(T)}>
              <option value="">Tous</option>
              {FLUIDES_PROPOSES.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </Champ>
        </div>
        <div style={{ minWidth: 200 }}>
          <Champ label="N° ou fournisseur" T={T}>
            <input value={filtres.recherche} onChange={(e) => setFiltres({ ...filtres, recherche: e.target.value })} style={champ(T)} />
          </Champ>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
          <input data-filtre="rendues" type="checkbox" checked={filtres.inclureRendues} onChange={(e) => setFiltres({ ...filtres, inclureRendues: e.target.checked })} />
          Afficher les bouteilles rendues au fournisseur
        </label>
        <button type="button" data-ouvrir-registre style={{ ...bouton(T), padding: "8px 12px", fontSize: FONT.sm.size }} onClick={() => setRegistre((x) => !x)}>
          <Icon as={BookOpen} size={14} /> {registre ? "Masquer le registre annuel" : "Registre annuel"}
        </button>
        {peutEcrire && (
          <button type="button" style={{ ...bouton(T), padding: "8px 12px", fontSize: FONT.sm.size }}
            onClick={() => { setMessage(null); setMouvement(null); setEdition({ id: null, updatedAt: null, saisie: bouteilleVide(aujourdhui) }); }}>
            <Icon as={Plus} size={14} /> Nouvelle bouteille
          </button>
        )}
      </div>

      {registre && (
        <BlocRegistreFluides T={T} bouteilles={bouteilles} mouvements={mouvements} interventions={interventions}
          equipements={equipements} chantiers={chantiers} aujourdhui={aujourdhui} />
      )}

      {sb && (
        <div data-formulaire-bouteille style={{ padding: 14, border: `1px solid ${T?.border}`, borderRadius: RADIUS.md, marginBottom: 16 }}>
          <b>{edition.id ? "Modifier la bouteille" : "Nouvelle bouteille"}</b>
          <div style={{ ...grille, marginTop: 10 }}>
            <Champ label="Fluide *" T={T}>
              <input list="fluides-bouteille" value={sb.fluide} onChange={(e) => majB({ fluide: e.target.value })} style={champ(T)} />
              <datalist id="fluides-bouteille">{FLUIDES_PROPOSES.map((f) => <option key={f} value={f} />)}</datalist>
            </Champ>
            <Champ label="N° / identifiant *" T={T}><input value={sb.numero} onChange={(e) => majB({ numero: e.target.value })} style={champ(T)} /></Champ>
            <Champ label="Fournisseur" T={T}><input value={sb.fournisseur} onChange={(e) => majB({ fournisseur: e.target.value })} style={champ(T)} /></Champ>
            <Champ label="Type *" T={T}>
              <select value={sb.type} onChange={(e) => majB({ type: e.target.value })} style={champ(T)}>
                {TYPES_BOUTEILLE.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Champ>
            <Champ label="Tare (kg, bouteille vide)" T={T}><input inputMode="decimal" value={sb.tare_kg} onChange={(e) => majB({ tare_kg: e.target.value })} style={champ(T)} /></Champ>
            <Champ label="Poids pesé à l'entrée (kg)" T={T}><input inputMode="decimal" value={sb.poids_entree_kg} onChange={(e) => majB({ poids_entree_kg: e.target.value })} style={champ(T)} /></Champ>
            <Champ label="Date d'entrée *" T={T}><input type="date" value={sb.date_entree} onChange={(e) => majB({ date_entree: e.target.value })} style={champ(T)} /></Champ>
            <Champ label="Observations" T={T}><input value={sb.observations} onChange={(e) => majB({ observations: e.target.value })} style={champ(T)} /></Champ>
          </div>
          {avertissementsBouteille(sb).map((a) => <p key={a} style={{ color: "#b45309", fontSize: FONT.xs.size, margin: "6px 0 0" }}>{a}</p>)}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" disabled={saving} onClick={enregistrerB} style={bouton(T)}>{saving ? "Enregistrement…" : "Enregistrer"}</button>
            <button type="button" onClick={() => setEdition(null)} style={bouton(T)}>Annuler</button>
          </div>
        </div>
      )}

      {bouteilles === null && erreurs.length === 0 && <p style={{ color: T?.textMuted }}>Chargement du stock…</p>}
      {synthese && synthese.bilans.length === 0 && <p style={{ color: T?.textMuted }}>Aucune bouteille enregistrée pour l'instant.</p>}
      {synthese && synthese.bilans.length > 0 && visibles.length === 0 && <p style={{ color: T?.textMuted }}>Aucune bouteille ne correspond aux filtres.</p>}

      {visibles.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {visibles.map((bl) => {
            const b = bl.bouteille;
            const deplie = ouverte === b.id;
            const possibles = mouvementsPossibles(bl);
            return (
              <li key={b.id} data-bouteille={b.id} style={{ padding: "10px 0", borderTop: `1px solid ${T?.border}` }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "baseline" }}>
                  <b>{bl.fluide}</b>
                  <span>n° {b.numero}</span>
                  <span style={{ color: T?.textSub }}>{b.fournisseur || "fournisseur non renseigné"}</span>
                  <span style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>{libelleTypeBouteille(b.type)}</span>
                  <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: COULEUR_ETAT[bl.etat] }}>{bl.etatTexte}</span>
                </div>
                <div data-kg-restant style={{ fontSize: FONT.sm.size, color: bl.calculable || bl.etat === "rendue" ? T?.text : "#b45309", marginTop: 2 }}>{bl.kgTexte}</div>
                {bl.anomalies.map((a) => <div key={a} style={{ fontSize: FONT.xs.size, color: "#ef4444" }}>Anomalie : {a}</div>)}
                {bl.ecarts.map((a) => <div key={a} style={{ fontSize: FONT.xs.size, color: "#b45309" }}>{a}</div>)}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  <button type="button" style={bouton(T)} onClick={() => setOuverte(deplie ? null : b.id)}>{deplie ? "Masquer l'historique" : `Historique (${bl.mouvements.length})`}</button>
                  {peutEcrire && <button type="button" style={bouton(T)} onClick={() => { setMessage(null); setMouvement(null); setEdition({ id: b.id, updatedAt: b.updated_at, saisie: depuisLigneBouteille(b) }); }}><Icon as={Pencil} size={12} /> Modifier</button>}
                  {peutEcrire && possibles.map((t) => (
                    <button key={t} type="button" data-mouvement={t} style={bouton(T)}
                      onClick={() => { setMessage(null); setEdition(null); setOuverte(b.id); setMouvement({ bouteilleId: b.id, saisie: mouvementVide(t, aujourdhui) }); }}>
                      <Icon as={ArrowRightLeft} size={12} /> {libelleTypeMouvement(t)}
                    </button>
                  ))}
                </div>

                {sm && mouvement.bouteilleId === b.id && (
                  <div data-formulaire-mouvement style={{ padding: 12, border: `1px solid ${T?.border}`, borderRadius: RADIUS.md, marginTop: 8 }}>
                    <b>{libelleTypeMouvement(sm.type)}</b>
                    <div style={{ ...grille, marginTop: 8 }}>
                      <Champ label="Date *" T={T}><input type="date" value={sm.date_mouvement} onChange={(e) => majM({ date_mouvement: e.target.value })} style={champ(T)} /></Champ>
                      <Champ label={sm.type === "pesee" ? "Poids pesé (kg) *" : "Poids pesé (kg, bouteille pleine ou partielle)"} T={T}>
                        <input inputMode="decimal" value={sm.poids_kg} onChange={(e) => majM({ poids_kg: e.target.value })} style={champ(T)} />
                      </Champ>
                      {sm.type === "sortie" && (
                        <>
                          <Champ label="Chantier" T={T}>
                            <select value={sm.chantier_id} onChange={(e) => majM({ chantier_id: e.target.value })} style={champ(T)}>
                              <option value="">—</option>
                              {(chantiers || []).map((c) => <option key={c.id} value={c.id}>{c.nom || c.id}</option>)}
                            </select>
                          </Champ>
                          <Champ label="Équipement du parc" T={T}>
                            <select value={sm.equipement_id} onChange={(e) => majM({ equipement_id: e.target.value, intervention_id: "" })} style={champ(T)}>
                              <option value="">—</option>
                              {equipements.map((x) => <option key={x.id} value={x.id}>{libelleEquipement(x)}</option>)}
                            </select>
                          </Champ>
                          <Champ label="Intervention" T={T}>
                            <select value={sm.intervention_id} onChange={(e) => majM({ intervention_id: e.target.value })} style={champ(T)}>
                              <option value="">—</option>
                              {interventionsProposees.map((x) => <option key={x.id} value={x.id}>{dateFr(String(x.date_intervention || "").slice(0, 10))} — {libelleTypeIntervention(x.type)}</option>)}
                            </select>
                          </Champ>
                        </>
                      )}
                      <Champ label="Technicien" T={T}><input value={sm.technicien_nom} onChange={(e) => majM({ technicien_nom: e.target.value })} style={champ(T)} /></Champ>
                      <Champ label="Observations" T={T}><input value={sm.observations} onChange={(e) => majM({ observations: e.target.value })} style={champ(T)} /></Champ>
                    </div>
                    {avertissementsMouvement(sm).map((a) => <p key={a} style={{ color: "#b45309", fontSize: FONT.xs.size, margin: "6px 0 0" }}>{a}</p>)}
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <button type="button" disabled={saving} onClick={enregistrerM} style={bouton(T)}>{saving ? "Enregistrement…" : "Enregistrer"}</button>
                      <button type="button" onClick={() => setMouvement(null)} style={bouton(T)}>Annuler</button>
                    </div>
                  </div>
                )}

                {deplie && (
                  <div data-historique style={{ marginTop: 8, fontSize: FONT.sm.size }}>
                    <div>Entrée le {dateFr(String(b.date_entree || "").slice(0, 10)) || "date non renseignée"} — poids {kgFr(b.poids_entree_kg)}, tare {lireNombre(b.tare_kg) === null ? "non renseignée" : `${nombreFr(lireNombre(b.tare_kg))} kg`}
                      {bl.kgAchetes !== null ? ` — ${nombreFr(bl.kgAchetes)} kg de fluide achetés` : ""}</div>
                    {bl.mouvements.map((m) => (
                      <div key={m.id} style={{ paddingLeft: 10, borderLeft: `2px solid ${T?.border}`, marginTop: 4 }}>
                        {dateFr(String(m.date_mouvement || "").slice(0, 10))} — {libelleTypeMouvement(m.type)} — {kgFr(m.poids_kg)}
                        {m.chantier_id ? ` — chantier ${nomChantier(m.chantier_id)}` : ""}
                        {m.equipement_id ? ` — ${libelleEquipement(equipement(m.equipement_id))}` : ""}
                        {m.intervention_id ? ` — intervention ${intervention(m.intervention_id) ? libelleTypeIntervention(intervention(m.intervention_id).type) : "introuvable"}` : ""}
                        {m.technicien_nom ? ` — ${m.technicien_nom}` : ""}
                      </div>
                    ))}
                    {bl.sorties.length > 0 && (
                      <div style={{ marginTop: 6 }}>
                        <b>Bilan des sorties</b>
                        {bl.sorties.map((s) => (
                          <div key={s.mouvement.id} data-sortie>
                            Sortie du {dateFr(s.date) || "date non renseignée"}{s.dateRetour ? ` (retour le ${dateFr(s.dateRetour)})` : ""} : {s.texte}
                            {s.intervention ? <span style={{ color: T?.textSub }}> — {s.intervention}</span> : null}
                          </div>
                        ))}
                      </div>
                    )}
                    {bl.renduFournisseur && <div style={{ marginTop: 4 }}>{bl.renduFournisseur.texte}</div>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
