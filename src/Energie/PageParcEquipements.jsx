// src/Energie/PageParcEquipements.jsx — page « Parc d'équipements » de
// l'espace Profero Énergie (projet Pôle Énergie, tâche 1.1).
//
// Liste les équipements clim (client, adresse, modèle, fluide, charge,
// t éq. CO₂, fréquence et prochain contrôle d'étanchéité, garantie), avec des
// filtres simples (client, fluide, contrôle dû) et un formulaire de création
// et de modification. Pas de suppression : « Retiré du parc » (date + motif).
//
// Page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs) : jamais
// affichée dans Rénovation. L'entrée automatique des unités d'une fiche de
// mise en service signée est la tâche 1.2. Tâche 1.3a : bouton
// « Interventions » sur chaque ligne (historique de l'équipement et
// « Nouvelle intervention ») ; le prochain contrôle d'étanchéité part du
// dernier contrôle VALIDÉ (interventions.mjs, même calcul que la page
// « Interventions »).
//
// Calculs : parcEquipements.mjs (module pur, date du jour passée en
// paramètre). Lecture / écriture : parcEquipementsDonnees.js.
//
// Tâche 4.3 : tableau « À faire » en tête de page (BlocRelancesEnergie.jsx),
// limité aux rubriques dont l'utilisateur peut ouvrir la page
// (`pageAutorisee`, fourni par App.jsx = canAccess) ; « Voir l'équipement »
// ouvre le panneau « Interventions » de la ligne.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Snowflake, Plus, AlertTriangle, Pencil, Wrench } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import {
  syntheseEquipement, filtrerEquipements, equipementsChargeARepartir, equipementVide, depuisLigne, erreursSaisie, teqCo2, frequenceControle,
  libelleTypeUnite, nombreFr, TYPES_UNITE_PARC, FLUIDES_PROPOSES, NON_RENSEIGNE,
} from "./parcEquipements.js";
import { chargerEquipements, creerEquipement, enregistrerEquipement } from "./parcEquipementsDonnees.js";
import { chargerClients, libelleClient } from "../Renovation/clientsDonnees.js";
import { historiqueEquipement, datesDernierControleValide, dernierControleEtancheite } from "./interventions.js";
import { chargerInterventions } from "./interventionsDonnees.js";
import { HistoriqueInterventions, FormulaireIntervention } from "./BlocInterventions.jsx";
import { dateDuJour } from "../Renovation/dateDuJour.js";
import BlocRelancesEnergie from "./BlocRelancesEnergie.jsx";

export const TITRE_PAGE_PARC = "Parc d'équipements";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 };
const COULEUR_ETAT = { du: "#ef4444", non_calculable: "#f59e0b", date_inconnue: "#f59e0b", inconnue: "#f59e0b", terminee: "#94a3b8" };

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

function adresseClient(c) {
  if (!c) return "";
  return [c.adresse, c.adresse_complement, [c.code_postal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

export default function PageParcEquipements({ T, profil = null, chantiers = [], pageAutorisee = null, onOuvrirPage = null }) {
  const acc = getBranchAccent("energie");
  const aujourdhui = dateDuJour();
  const auteur = profil?.nom || profil?.email || null;
  const [liste, setListe] = useState(null);          // null = pas encore lue ou illisible
  const [erreurLecture, setErreurLecture] = useState(null);
  const [clients, setClients] = useState({ liste: [], erreur: null });
  const [filtres, setFiltres] = useState({ client: "", fluide: "", controleDu: false, inclureRetires: false });
  const [edition, setEdition] = useState(null);      // { id|null, updatedAt, saisie, ligne }
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);      // { type, texte }
  const [interventions, setInterventions] = useState({ liste: null, erreur: null });
  const [ouvert, setOuvert] = useState(null);        // { id, nouvelle } : panneau « Interventions » d'un équipement
  const [versionLecture, setVersionLecture] = useState(0); // relu à chaque rechargement (tableau « À faire »)
  const peutValider = !!profil && String(profil.role || "").toLowerCase() !== "ouvrier";

  const recharger = useCallback(async () => {
    const r = await chargerEquipements();
    setListe(r.liste);
    setErreurLecture(r.erreur);
    const i = await chargerInterventions();
    setInterventions({ liste: i.liste, erreur: i.erreur });
    setVersionLecture((v) => v + 1);
  }, []);

  useEffect(() => {
    recharger();
    chargerClients().then(({ clients: l, erreur }) => setClients({ liste: l || [], erreur }));
  }, [recharger]);

  const datesDernierControle = useMemo(() => datesDernierControleValide(interventions.liste || []), [interventions.liste]);
  const visibles = useMemo(() => filtrerEquipements(liste || [], filtres, aujourdhui, { datesDernierControle }), [liste, filtres, aujourdhui, datesDernierControle]);
  const aRepartir = useMemo(() => equipementsChargeARepartir(liste || []), [liste]);
  const nomChantier = (id) => (chantiers || []).find((c) => String(c.id) === String(id))?.nom || id;

  const ouvrir = (ligne) => {
    setMessage(null);
    setEdition(ligne
      ? { id: ligne.id, updatedAt: ligne.updated_at, saisie: depuisLigne(ligne), ligne }
      : { id: null, updatedAt: null, saisie: equipementVide(), ligne: null });
  };
  const maj = (patch) => setEdition((e) => ({ ...e, saisie: { ...e.saisie, ...patch } }));

  const choisirClient = (id) => {
    const c = clients.liste.find((x) => String(x.id) === String(id));
    if (!c) { maj({ client_id: "" }); return; }
    maj({ client_id: c.id, client_nom: libelleClient(c), adresse: edition.saisie.adresse || adresseClient(c) });
  };

  const enregistrer = async () => {
    const erreurs = erreursSaisie(edition.saisie);
    if (erreurs.length) { setMessage({ type: "erreur", texte: `À corriger avant d'enregistrer : ${erreurs.join(" ; ")}.` }); return; }
    setSaving(true);
    const r = edition.id
      ? await enregistrerEquipement(edition.id, edition.saisie, { updatedAt: edition.updatedAt, auteur })
      : await creerEquipement(edition.saisie, auteur);
    setSaving(false);
    if (r.erreur) { setMessage({ type: "erreur", texte: `Non enregistré : ${r.erreur}` }); return; }
    setMessage({ type: "ok", texte: "Équipement enregistré." });
    setEdition(null);
    recharger();
  };

  // « Voir l'équipement » depuis le tableau « À faire » : filtres levés, panneau ouvert, ligne amenée à l'écran.
  const voirEquipement = (id) => {
    setEdition(null);
    setFiltres({ client: "", fluide: "", controleDu: false, inclureRetires: true });
    setOuvert({ id, nouvelle: false });
    setTimeout(() => {
      const el = typeof document !== "undefined" ? document.querySelector(`[data-panneau-interventions="${id}"]`) : null;
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  };

  const s = edition?.saisie;
  const apercu = s ? teqCo2({ fluide: s.fluide, chargeKg: s.charge_kg, typeUnite: s.type_unite }) : null;

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", color: T?.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Icon as={Snowflake} size={22} color={acc.accent} />
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{TITRE_PAGE_PARC}</h1>
      </div>
      <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 16px" }}>
        Chaque unité de climatisation posée, avec sa charge de fluide, son équivalent CO₂ et ses échéances (contrôle d'étanchéité, garantie).
        Les unités d'une fiche de mise en service signée y entrent automatiquement, au moment de la signature.
      </p>

      {message && (
        <div role="status" style={{ padding: "8px 12px", borderRadius: RADIUS.md, marginBottom: 12, fontSize: FONT.sm.size,
          background: message.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)", color: message.type === "ok" ? "#16a34a" : "#ef4444" }}>
          {message.texte}
        </div>
      )}

      {!edition && (
        <>
          <BlocRelancesEnergie T={T} aujourdhui={aujourdhui}
            parc={liste} erreurParc={erreurLecture} interventions={interventions.liste} erreurInterventions={interventions.erreur}
            chargement={versionLecture === 0}
            pageAutorisee={pageAutorisee} onOuvrirPage={onOuvrirPage} onOuvrirEquipement={voirEquipement} version={versionLecture} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginBottom: 14 }}>
            <div style={{ minWidth: 200, flex: "1 1 200px" }}>
              <Champ label="Client ou adresse" T={T}>
                <input data-filtre="client" style={champ(T)} value={filtres.client} placeholder="Rechercher…" onChange={(e) => setFiltres({ ...filtres, client: e.target.value })} />
              </Champ>
            </div>
            <div style={{ minWidth: 160 }}>
              <Champ label="Fluide" T={T}>
                <select data-filtre="fluide" style={champ(T)} value={filtres.fluide} onChange={(e) => setFiltres({ ...filtres, fluide: e.target.value })}>
                  <option value="">Tous</option>
                  {FLUIDES_PROPOSES.map((f) => <option key={f} value={f}>{f}</option>)}
                  <option value="inconnu">Inconnu ou non renseigné</option>
                </select>
              </Champ>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
              <input data-filtre="controle-du" type="checkbox" checked={filtres.controleDu} onChange={(e) => setFiltres({ ...filtres, controleDu: e.target.checked })} />
              Contrôle dû
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
              <input type="checkbox" checked={filtres.inclureRetires} onChange={(e) => setFiltres({ ...filtres, inclureRetires: e.target.checked })} />
              Afficher les équipements retirés
            </label>
            <button onClick={() => ouvrir(null)} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px",
              borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              <Icon as={Plus} size={16} color="#fff" /> Nouvel équipement
            </button>
          </div>

          {liste === null && !erreurLecture && <p style={{ color: T?.textMuted }}>Chargement du parc…</p>}
          {erreurLecture && (
            <p style={{ color: "#ef4444", display: "flex", gap: 6, alignItems: "center" }}>
              <Icon as={AlertTriangle} size={16} color="#ef4444" /> Parc illisible pour l'instant ({erreurLecture}) : la liste n'est pas vide, elle n'a pas pu être lue.
            </p>
          )}
          {aRepartir.length > 0 && (
            <div data-alerte="charge-a-repartir" role="status" style={{ padding: "8px 12px", borderRadius: RADIUS.md, marginBottom: 12, fontSize: FONT.sm.size,
              background: "rgba(245,158,11,0.12)", color: "#b45309", display: "flex", gap: 6, alignItems: "center" }}>
              <Icon as={AlertTriangle} size={16} color="#b45309" />
              Charge du circuit à répartir : {aRepartir.length} unité{aRepartir.length > 1 ? "s" : ""} extérieure{aRepartir.length > 1 ? "s" : ""} d'une même fiche de mise en service
              (une seule charge saisie pour plusieurs unités extérieures). Saisissez la charge de chacune avec « Modifier ».
            </div>
          )}
          {liste && liste.length === 0 && <p style={{ color: T?.textMuted }}>Aucun équipement dans le parc pour l'instant. « Nouvel équipement » pour en ajouter un.</p>}
          {liste && liste.length > 0 && visibles.length === 0 && <p style={{ color: T?.textMuted }}>Aucun équipement ne correspond aux filtres.</p>}

          {visibles.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size }}>
                <thead>
                  <tr style={{ textAlign: "left", color: T?.textSub }}>
                    {["Client", "Adresse", "Équipement", "Fluide", "Charge", "t éq. CO₂", "Contrôle d'étanchéité", "Garantie", ""].map((h) => (
                      <th key={h} style={{ padding: "8px 6px", borderBottom: `1px solid ${T?.border}`, fontWeight: 700 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((e) => {
                    const syn = syntheseEquipement(e, aujourdhui, liste || [], { datesDernierControle });
                    const dernier = dernierControleEtancheite(interventions.liste || [], e.id);
                    const panneau = ouvert?.id === e.id;
                    return (
                      <React.Fragment key={e.id}>
                      <tr style={{ borderBottom: `1px solid ${T?.border}`, opacity: syn.retire ? 0.6 : 1 }}>
                        <td style={{ padding: "8px 6px", fontWeight: 600 }}>{e.client_nom || NON_RENSEIGNE}{e.chantier_id ? <div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>Chantier : {nomChantier(e.chantier_id)}</div> : null}</td>
                        <td style={{ padding: "8px 6px" }}>{e.adresse || NON_RENSEIGNE}</td>
                        <td style={{ padding: "8px 6px" }}>
                          {[e.marque, e.modele].filter(Boolean).join(" ") || NON_RENSEIGNE}
                          <div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>{libelleTypeUnite(e.type_unite)}{e.numero_serie ? ` · n° ${e.numero_serie}` : ""}{e.puissance_kw != null ? ` · ${nombreFr(Number(e.puissance_kw), 2)} kW` : ""}</div>
                          {e.mise_en_service_id && <div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>Issu d'une fiche de mise en service signée</div>}
                          {syn.retrait && <div style={{ fontSize: FONT.xs.size, color: "#94a3b8" }}>{syn.retrait}</div>}
                        </td>
                        <td style={{ padding: "8px 6px" }}>{e.fluide || NON_RENSEIGNE}</td>
                        <td style={{ padding: "8px 6px" }}>{e.charge_kg != null ? `${nombreFr(Number(e.charge_kg))} kg` : "non renseignée"}</td>
                        <td style={{ padding: "8px 6px", color: syn.co2.calculable ? T?.text : COULEUR_ETAT.non_calculable }} title={syn.co2.raison || ""}>{syn.co2.texte}</td>
                        <td style={{ padding: "8px 6px" }}>
                          <div>{syn.retire ? "—" : syn.frequence.libelle}</div>
                          <div style={{ fontSize: FONT.xs.size, color: COULEUR_ETAT[syn.controle.etat] || T?.textMuted, fontWeight: syn.controle.etat === "du" ? 700 : 400 }}>{syn.controle.texte}</div>
                          {!syn.retire && interventions.liste && (dernier.valide || dernier.enAttente.length > 0) && (
                            <div data-dernier-controle style={{ fontSize: FONT.xs.size, color: dernier.valide?.resultat_etancheite === "fuite" ? "#ef4444" : T?.textMuted }}>{dernier.texte}</div>
                          )}
                        </td>
                        <td style={{ padding: "8px 6px", color: COULEUR_ETAT[syn.garantie.etat] || T?.text }}>{syn.garantie.texte}</td>
                        <td style={{ padding: "8px 6px" }}>
                          <button onClick={() => ouvrir(e)} title="Modifier" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: RADIUS.md,
                            border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
                            <Icon as={Pencil} size={13} /> Modifier
                          </button>
                          <button data-action="interventions" onClick={() => setOuvert(panneau ? null : { id: e.id, nouvelle: false })} title="Interventions" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: RADIUS.md, marginTop: 4,
                            border: `1px solid ${panneau ? acc.accent : T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
                            <Icon as={Wrench} size={13} /> Interventions
                          </button>
                        </td>
                      </tr>
                      {panneau && (
                        <tr data-panneau-interventions={e.id}>
                          <td colSpan={9} style={{ padding: "4px 6px 14px", background: T?.card }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                              <b style={{ fontSize: FONT.sm.size }}>Historique des interventions</b>
                              {!ouvert.nouvelle && !syn.retire && (
                                <button onClick={() => setOuvert({ id: e.id, nouvelle: true })} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: RADIUS.md,
                                  border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                                  <Icon as={Plus} size={14} color="#fff" /> Nouvelle intervention
                                </button>
                              )}
                            </div>
                            {interventions.erreur && <p style={{ color: "#ef4444", fontSize: FONT.sm.size }}>Interventions illisibles pour l'instant ({interventions.erreur}) : l'historique n'est pas vide, il n'a pas pu être lu.</p>}
                            {ouvert.nouvelle && (
                              <FormulaireIntervention equipement={e} T={T} auteur={auteur} aujourdhui={aujourdhui} peutValider={peutValider}
                                onAnnuler={() => setOuvert({ id: e.id, nouvelle: false })}
                                onFini={(_l, opt) => { if (!opt?.garderOuvert) setOuvert({ id: e.id, nouvelle: false }); setMessage({ type: "ok", texte: "Intervention enregistrée." }); recharger(); }} />
                            )}
                            {interventions.liste && (
                              <HistoriqueInterventions historique={historiqueEquipement(interventions.liste, e.id)} T={T} auteur={auteur} peutValider={peutValider} onChange={() => recharger()} />
                            )}
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {edition && s && (
        <div style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.lg, padding: 16, background: T?.card }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 12px" }}>{edition.id ? "Modifier l'équipement" : "Nouvel équipement"}</h2>

          <div style={grille}>
            <Champ label="Client existant (facultatif)" T={T}>
              <select style={champ(T)} value={s.client_id} onChange={(e) => choisirClient(e.target.value)}>
                <option value="">— Aucun (saisir le nom) —</option>
                {clients.liste.map((c) => <option key={c.id} value={c.id}>{libelleClient(c)}</option>)}
              </select>
              {clients.erreur && <span style={{ fontSize: FONT.xs.size, color: "#ef4444" }}>Liste des clients illisible : {clients.erreur}</span>}
            </Champ>
            <Champ label="Client (nom affiché) *" T={T}><input style={champ(T)} value={s.client_nom} onChange={(e) => maj({ client_nom: e.target.value })} /></Champ>
            <Champ label="Adresse" T={T}><input style={champ(T)} value={s.adresse} onChange={(e) => maj({ adresse: e.target.value })} /></Champ>
            <Champ label="Chantier (facultatif)" T={T}>
              <select style={champ(T)} value={s.chantier_id} onChange={(e) => maj({ chantier_id: e.target.value })}>
                <option value="">— Aucun —</option>
                {s.chantier_id && !(chantiers || []).some((c) => String(c.id) === String(s.chantier_id)) && <option value={s.chantier_id}>{s.chantier_id}</option>}
                {(chantiers || []).map((c) => <option key={c.id} value={c.id}>{c.nom || c.id}</option>)}
              </select>
            </Champ>
          </div>

          <div style={{ ...grille, marginTop: 12 }}>
            <Champ label="Type d'unité *" T={T}>
              <select style={champ(T)} value={s.type_unite} onChange={(e) => maj({ type_unite: e.target.value })}>
                {TYPES_UNITE_PARC.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Champ>
            <Champ label="Marque" T={T}><input style={champ(T)} value={s.marque} onChange={(e) => maj({ marque: e.target.value })} /></Champ>
            <Champ label="Modèle" T={T}><input style={champ(T)} value={s.modele} onChange={(e) => maj({ modele: e.target.value })} /></Champ>
            <Champ label="N° de série" T={T}><input style={champ(T)} value={s.numero_serie} onChange={(e) => maj({ numero_serie: e.target.value })} /></Champ>
            <Champ label="Puissance (kW)" T={T}><input style={champ(T)} inputMode="decimal" value={s.puissance_kw} onChange={(e) => maj({ puissance_kw: e.target.value })} /></Champ>
          </div>

          <div style={{ ...grille, marginTop: 12 }}>
            <Champ label="Fluide" T={T}>
              <input style={champ(T)} list="parc-fluides" value={s.fluide} placeholder="R32, R410A…" onChange={(e) => maj({ fluide: e.target.value })} />
              <datalist id="parc-fluides">{FLUIDES_PROPOSES.map((f) => <option key={f} value={f} />)}</datalist>
            </Champ>
            <Champ label="Charge (kg)" T={T}><input style={champ(T)} inputMode="decimal" value={s.charge_kg} onChange={(e) => maj({ charge_kg: e.target.value })} /></Champ>
            <Champ label="Date de mise en service" T={T}><input type="date" style={champ(T)} value={s.date_mise_en_service} onChange={(e) => maj({ date_mise_en_service: e.target.value })} /></Champ>
            <Champ label="Fin de garantie fabricant" T={T}><input type="date" style={champ(T)} value={s.fin_garantie} onChange={(e) => maj({ fin_garantie: e.target.value })} /></Champ>
          </div>
          {apercu && (
            <p style={{ fontSize: FONT.sm.size, margin: "10px 0 0", color: apercu.calculable ? T?.textSub : COULEUR_ETAT.non_calculable }}>
              {apercu.texte} — {frequenceControle(apercu.tonnes).libelle}
            </p>
          )}

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T?.border}` }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, fontWeight: 700 }}>
              <input type="checkbox" checked={!!s.retire} onChange={(e) => maj({ retire: e.target.checked })} />
              Retiré du parc (déposé, remplacé…)
            </label>
            {s.retire && (
              <div style={{ ...grille, marginTop: 8 }}>
                <Champ label="Date du retrait *" T={T}><input type="date" style={champ(T)} value={s.retire_le} onChange={(e) => maj({ retire_le: e.target.value })} /></Champ>
                <Champ label="Motif *" T={T}><input style={champ(T)} value={s.retrait_motif} onChange={(e) => maj({ retrait_motif: e.target.value })} /></Champ>
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button disabled={saving} onClick={enregistrer} style={{ padding: "9px 16px", borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: saving ? "wait" : "pointer", fontFamily: "inherit" }}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
            <button disabled={saving} onClick={() => { setEdition(null); setMessage(null); }} style={{ padding: "9px 16px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
