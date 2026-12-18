// src/Energie/PageContratsEntretien.jsx — page « Contrats d'entretien » de
// l'espace Profero Énergie (projet Pôle Énergie, tâche 4.1).
//
// Liste les contrats d'entretien (client, formule, prix annuel HT, échéance et
// reconduction, prochaine visite, équipements couverts), avec des filtres
// (client, visite due, à reconduire, contrats terminés) et un formulaire de
// création et de modification. Pas de suppression : « Résilié » (date +
// motif) ; un équipement décoché est retiré du contrat à la date du jour.
//
// Une visite réalisée = une intervention « entretien » validée de la page
// « Interventions » (saisie depuis la page « Parc ») : rien n'est saisi ici.
//
// Page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs) : jamais
// affichée dans Rénovation. Calculs : contratsEntretien.mjs (module pur, date
// du jour passée en paramètre). Lecture / écriture : contratsEntretienDonnees.js.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileSignature, Plus, AlertTriangle, Pencil } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import {
  syntheseContrat, filtrerContrats, totalContrats, contratVide, depuisLigne, erreursSaisie, liaisonsActives, equipementsProposes,
  FORMULES_CONTRAT,
} from "./contratsEntretien.js";
import { chargerContrats, creerContrat, enregistrerContrat } from "./contratsEntretienDonnees.js";
import { chargerEquipements } from "./parcEquipementsDonnees.js";
import { chargerInterventions } from "./interventionsDonnees.js";
import { libelleEquipement } from "./interventions.js";
import { NON_RENSEIGNE } from "./parcEquipements.js";
import { chargerClients, libelleClient } from "../Renovation/clientsDonnees.js";
import { dateDuJour } from "../Renovation/dateDuJour.js";

export const TITRE_PAGE_CONTRATS = "Contrats d'entretien";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 };
const COULEUR_ETAT = {
  due: "#ef4444", a_reconduire: "#f59e0b", echu: "#94a3b8", resilie: "#94a3b8", termine: "#94a3b8",
  non_renseignee: "#f59e0b", date_inconnue: "#f59e0b", periodicite_inconnue: "#f59e0b", aucun_equipement: "#f59e0b",
};

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

function adresseClient(c) {
  if (!c) return "";
  return [c.adresse, c.adresse_complement, [c.code_postal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

export default function PageContratsEntretien({ T, profil = null, chantiers = [] }) {
  const acc = getBranchAccent("energie");
  const aujourdhui = dateDuJour();
  const auteur = profil?.nom || profil?.email || null;
  const [donnees, setDonnees] = useState({ contrats: null, liaisons: null, erreur: null });
  const [parc, setParc] = useState({ liste: null, erreur: null });
  const [interventions, setInterventions] = useState({ liste: null, erreur: null });
  const [clients, setClients] = useState({ liste: [], erreur: null });
  const [filtres, setFiltres] = useState({ client: "", visiteDue: false, aReconduire: false, inclureTermines: false });
  const [edition, setEdition] = useState(null);      // { id|null, updatedAt, saisie, tous }
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const recharger = useCallback(async () => {
    const [c, e, i] = await Promise.all([chargerContrats(), chargerEquipements(), chargerInterventions()]);
    setDonnees(c);
    setParc({ liste: e.liste, erreur: e.erreur });
    setInterventions({ liste: i.liste, erreur: i.erreur });
  }, []);
  useEffect(() => {
    recharger();
    chargerClients().then(({ clients: l, erreur }) => setClients({ liste: l || [], erreur }));
  }, [recharger]);

  const contexte = useMemo(() => ({ equipements: parc.liste || [], liaisons: donnees.liaisons || [], interventions: interventions.liste || [] }),
    [parc.liste, donnees.liaisons, interventions.liste]);
  const visibles = useMemo(() => filtrerContrats(donnees.contrats || [], filtres, contexte, aujourdhui), [donnees.contrats, filtres, contexte, aujourdhui]);
  const total = useMemo(() => totalContrats(donnees.contrats || [], aujourdhui), [donnees.contrats, aujourdhui]);
  // Visites calculées sur des données incomplètes : on le dit, jamais « aucune visite due ».
  const calculIncomplet = parc.erreur || interventions.erreur;
  const nomChantier = (id) => (chantiers || []).find((c) => String(c.id) === String(id))?.nom || id;

  const ouvrir = (ligne) => {
    setMessage(null);
    setEdition(ligne
      ? { id: ligne.id, updatedAt: ligne.updated_at, saisie: depuisLigne(ligne, donnees.liaisons || []), tous: false }
      : { id: null, updatedAt: null, saisie: contratVide(), tous: false });
  };
  const maj = (patch) => setEdition((e) => ({ ...e, saisie: { ...e.saisie, ...patch } }));
  const choisirClient = (id) => {
    const c = clients.liste.find((x) => String(x.id) === String(id));
    if (!c) { maj({ client_id: "" }); return; }
    maj({ client_id: c.id, client_nom: libelleClient(c), adresse: edition.saisie.adresse || adresseClient(c) });
  };
  const choisirFormule = (id) => {
    const f = FORMULES_CONTRAT.find((x) => x.id === id);
    maj({ formule: id, ...(f ? { periodicite_mois: String(f.periodiciteMois) } : {}) });
  };
  const basculerEquipement = (id) => {
    const ids = edition.saisie.equipement_ids || [];
    maj({ equipement_ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
  };

  const enregistrer = async () => {
    const erreurs = erreursSaisie(edition.saisie);
    if (erreurs.length) { setMessage({ type: "erreur", texte: `À corriger avant d'enregistrer : ${erreurs.join(" ; ")}.` }); return; }
    setSaving(true);
    const r = edition.id
      ? await enregistrerContrat(edition.id, edition.saisie, { updatedAt: edition.updatedAt, auteur, aujourdhui, liaisons: donnees.liaisons || [] })
      : await creerContrat(edition.saisie, { auteur, aujourdhui });
    setSaving(false);
    if (r.erreur) {
      setMessage({ type: "erreur", texte: `Non enregistré : ${r.erreur}` });
      if (r.ligne) { setEdition(null); recharger(); }
      return;
    }
    setMessage({ type: "ok", texte: "Contrat enregistré." });
    setEdition(null);
    recharger();
  };

  const s = edition?.saisie;
  const proposes = s ? equipementsProposes(parc.liste || [], s, s.equipement_ids, { tous: edition.tous }) : [];

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", color: T?.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Icon as={FileSignature} size={22} color={acc.accent} />
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{TITRE_PAGE_CONTRATS}</h1>
      </div>
      <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 16px" }}>
        Les contrats d'entretien des clients, rattachés aux équipements du parc : formule (visite obligatoire tous les 2 ans au plus, option annuelle, dépannage prioritaire), prix annuel HT, échéance et reconduction, prochaine visite.
        Une visite réalisée est une intervention « Entretien » validée (saisie depuis la page « Parc ») : la prochaine visite part du dernier entretien validé, sinon du début du contrat.
      </p>

      {message && (
        <div role="status" style={{ padding: "8px 12px", borderRadius: RADIUS.md, marginBottom: 12, fontSize: FONT.sm.size,
          background: message.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)", color: message.type === "ok" ? "#16a34a" : "#ef4444" }}>
          {message.texte}
        </div>
      )}

      {!edition && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginBottom: 14 }}>
            <div style={{ minWidth: 200, flex: "1 1 200px" }}>
              <Champ label="Client ou adresse" T={T}>
                <input data-filtre="client" style={champ(T)} value={filtres.client} placeholder="Rechercher…" onChange={(e) => setFiltres({ ...filtres, client: e.target.value })} />
              </Champ>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
              <input data-filtre="visite-due" type="checkbox" checked={filtres.visiteDue} onChange={(e) => setFiltres({ ...filtres, visiteDue: e.target.checked })} />
              Visite due
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
              <input data-filtre="a-reconduire" type="checkbox" checked={filtres.aReconduire} onChange={(e) => setFiltres({ ...filtres, aReconduire: e.target.checked })} />
              À reconduire (échéance dans moins d'un mois)
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
              <input type="checkbox" checked={filtres.inclureTermines} onChange={(e) => setFiltres({ ...filtres, inclureTermines: e.target.checked })} />
              Afficher les contrats résiliés ou échus
            </label>
            <button onClick={() => ouvrir(null)} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px",
              borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              <Icon as={Plus} size={16} color="#fff" /> Nouveau contrat
            </button>
          </div>

          {donnees.contrats === null && !donnees.erreur && <p style={{ color: T?.textMuted }}>Chargement des contrats…</p>}
          {donnees.erreur && (
            <p style={{ color: "#ef4444", display: "flex", gap: 6, alignItems: "center" }}>
              <Icon as={AlertTriangle} size={16} color="#ef4444" /> Contrats illisibles pour l'instant ({donnees.erreur}) : la liste n'est pas vide, elle n'a pas pu être lue.
            </p>
          )}
          {calculIncomplet && (
            <p data-alerte="calcul-incomplet" style={{ color: "#ef4444", fontSize: FONT.sm.size }}>
              {parc.erreur ? `Parc illisible (${parc.erreur}) : les équipements ne peuvent pas être nommés. ` : ""}
              {interventions.erreur ? `Interventions illisibles (${interventions.erreur}) : les prochaines visites affichées ne tiennent pas compte des entretiens réalisés.` : ""}
            </p>
          )}
          {donnees.contrats && donnees.contrats.length > 0 && (
            <div data-total-contrats style={{ fontSize: FONT.sm.size, marginBottom: 14, padding: "8px 12px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}` }}>
              <b>{total.texte}</b>
            </div>
          )}
          {donnees.contrats && donnees.contrats.length === 0 && <p style={{ color: T?.textMuted }}>Aucun contrat d'entretien pour l'instant. « Nouveau contrat » pour en créer un.</p>}
          {donnees.contrats && donnees.contrats.length > 0 && visibles.length === 0 && <p style={{ color: T?.textMuted }}>Aucun contrat ne correspond aux filtres.</p>}

          {visibles.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size }}>
                <thead>
                  <tr style={{ textAlign: "left", color: T?.textSub }}>
                    {["Client", "Formule", "Prix annuel HT", "Échéance", "Prochaine visite", "Équipements couverts", ""].map((h) => (
                      <th key={h} style={{ padding: "8px 6px", borderBottom: `1px solid ${T?.border}`, fontWeight: 700 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((c) => {
                    const syn = syntheseContrat(c, contexte, aujourdhui);
                    const couverts = liaisonsActives(c.id, donnees.liaisons || []);
                    return (
                      <tr key={c.id} data-contrat={c.id} style={{ borderBottom: `1px solid ${T?.border}`, verticalAlign: "top" }}>
                        <td style={{ padding: "8px 6px", fontWeight: 600 }}>
                          {c.client_nom || NON_RENSEIGNE}
                          <div style={{ fontSize: FONT.xs.size, color: T?.textMuted, fontWeight: 400 }}>{c.adresse || "adresse non renseignée"}</div>
                          {c.chantier_id && <div style={{ fontSize: FONT.xs.size, color: T?.textMuted, fontWeight: 400 }}>Chantier : {nomChantier(c.chantier_id)}</div>}
                        </td>
                        <td style={{ padding: "8px 6px" }}>{syn.formule}<div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>{syn.periodicite}</div></td>
                        <td style={{ padding: "8px 6px", color: c.prix_annuel_ht == null ? COULEUR_ETAT.non_renseignee : T?.text }}>{syn.prix}</td>
                        <td style={{ padding: "8px 6px", color: COULEUR_ETAT[syn.echeance.etat] || T?.text, fontWeight: syn.echeance.etat === "a_reconduire" ? 700 : 400 }}>
                          {syn.echeance.texte}
                          {c.motif_resiliation && <div style={{ fontSize: FONT.xs.size, color: T?.textMuted, fontWeight: 400 }}>Motif : {c.motif_resiliation}</div>}
                        </td>
                        <td style={{ padding: "8px 6px", color: COULEUR_ETAT[syn.visite.etat] || T?.text, fontWeight: syn.visite.etat === "due" ? 700 : 400 }}>{syn.visite.texte}</td>
                        <td style={{ padding: "8px 6px" }}>
                          {couverts.length === 0 && <span style={{ color: COULEUR_ETAT.aucun_equipement }}>Aucun équipement rattaché</span>}
                          {syn.visite.parEquipement.map((p) => (
                            <div key={p.equipementId} data-equipement-couvert={p.equipementId} style={{ marginBottom: 4 }}>
                              <div>{libelleEquipement(p.equipement)}</div>
                              <div style={{ fontSize: FONT.xs.size, color: COULEUR_ETAT[p.etat] || T?.textMuted }}>{p.texte}</div>
                            </div>
                          ))}
                        </td>
                        <td style={{ padding: "8px 6px" }}>
                          <button onClick={() => ouvrir(c)} title="Modifier" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: RADIUS.md,
                            border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
                            <Icon as={Pencil} size={13} /> Modifier
                          </button>
                        </td>
                      </tr>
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
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 12px" }}>{edition.id ? "Modifier le contrat" : "Nouveau contrat d'entretien"}</h2>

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
            <Champ label="Formule *" T={T}>
              <select style={champ(T)} value={s.formule} onChange={(e) => choisirFormule(e.target.value)}>
                {FORMULES_CONTRAT.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </Champ>
            <Champ label="Périodicité des visites (mois, 24 au plus)" T={T}><input style={champ(T)} inputMode="numeric" value={s.periodicite_mois} onChange={(e) => maj({ periodicite_mois: e.target.value })} /></Champ>
            <Champ label="Prix annuel HT (€)" T={T}><input style={champ(T)} inputMode="decimal" value={s.prix_annuel_ht} placeholder="non renseigné" onChange={(e) => maj({ prix_annuel_ht: e.target.value })} /></Champ>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingTop: 18 }}>
              <input type="checkbox" checked={!!s.depannage_prioritaire} onChange={(e) => maj({ depannage_prioritaire: e.target.checked })} />
              Dépannage prioritaire
            </label>
          </div>

          <div style={{ ...grille, marginTop: 12 }}>
            <Champ label="Date de début" T={T}><input type="date" style={champ(T)} value={s.date_debut} onChange={(e) => maj({ date_debut: e.target.value })} /></Champ>
            <Champ label="Durée d'une période (mois)" T={T}><input style={champ(T)} inputMode="numeric" value={s.duree_mois} onChange={(e) => maj({ duree_mois: e.target.value })} /></Champ>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingTop: 18 }}>
              <input type="checkbox" checked={s.reconduction_tacite !== false} onChange={(e) => maj({ reconduction_tacite: e.target.checked })} />
              Reconduction tacite à l'échéance
            </label>
          </div>
          <Champ label="Observations" T={T}><textarea style={{ ...champ(T), minHeight: 50, marginTop: 4 }} value={s.observations} onChange={(e) => maj({ observations: e.target.value })} /></Champ>

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T?.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <b style={{ fontSize: FONT.sm.size }}>Équipements couverts</b>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size }}>
                <input type="checkbox" checked={edition.tous} onChange={(e) => setEdition({ ...edition, tous: e.target.checked })} />
                Afficher tout le parc (pas seulement les équipements de ce client)
              </label>
            </div>
            {parc.erreur && <p style={{ color: "#ef4444", fontSize: FONT.sm.size }}>Parc illisible ({parc.erreur}) : les équipements ne peuvent pas être choisis pour l'instant.</p>}
            {!parc.erreur && proposes.length === 0 && <p style={{ color: T?.textMuted, fontSize: FONT.sm.size }}>Aucun équipement du parc pour ce client. Cochez « Afficher tout le parc » ou ajoutez l'équipement depuis la page « Parc ».</p>}
            {proposes.map((e) => (
              <label key={e.id} data-choix-equipement={e.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, marginTop: 4 }}>
                <input type="checkbox" checked={(s.equipement_ids || []).includes(String(e.id))} onChange={() => basculerEquipement(String(e.id))} />
                {libelleEquipement(e)}{e.retire_le ? " — retiré du parc" : ""}
              </label>
            ))}
            {edition.id && <p style={{ fontSize: FONT.xs.size, color: T?.textMuted, margin: "6px 0 0" }}>Un équipement décoché est retiré du contrat à la date du jour (rien n'est supprimé).</p>}
          </div>

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T?.border}` }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, fontWeight: 700 }}>
              <input type="checkbox" checked={!!s.resilie} onChange={(e) => maj({ resilie: e.target.checked })} />
              Contrat résilié
            </label>
            {s.resilie && (
              <div style={{ ...grille, marginTop: 8 }}>
                <Champ label="Date d'effet de la résiliation *" T={T}><input type="date" style={champ(T)} value={s.resilie_le} onChange={(e) => maj({ resilie_le: e.target.value })} /></Champ>
                <Champ label="Motif *" T={T}><input style={champ(T)} value={s.motif_resiliation} onChange={(e) => maj({ motif_resiliation: e.target.value })} /></Champ>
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
