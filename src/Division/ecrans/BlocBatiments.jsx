// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — bâtiments et niveaux d'une étude.
// Un niveau porte : libellé, altitude Z, épaisseur de plancher, hauteur sous
// plafond (en mètres). Vide = inconnu : affiché « inconnue », jamais 0
// (règles de saisie : saisieNiveau.mjs). Écritures : division_batiments et
// division_niveaux uniquement (src/Division/donnees/etudesDonnees.js).
// Colonne « Plan » : version courante du plan de chaque niveau (lue par
// EcranEtude), statut de la géométrie (non validée, validée, à revalider,
// refusée) et bouton d'ouverture du plan / de l'import du relevé (onglet Plan de
// l'étude). Sur un niveau sans plan, « Importer le relevé » est l'action
// attendue : bouton principal (projet design-profero-plan, tâche 3).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Map as IconePlan } from "lucide-react";
import { Icon } from "../../ui";
import { supabase } from "../../supabase";
import { listerBatiments, creerBatiment, listerNiveaux, creerNiveau, modifierNiveau } from "../donnees/etudesDonnees.js";
import { validerNiveau, afficherMetres, metresVersSaisie, niveauxDuBatiment } from "./saisieNiveau.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import { Pastille } from "./plan/ValidationGeometrie.jsx";

const NIVEAU_VIDE = { libelle: "", altitude: "", epaisseur: "", hsp: "" };

// Formulaire de niveau (création ou modification), champs texte.
function FormNiveau({ s, T, acc, initial, enCours, erreurs, onAnnuler, onValider, libelleBouton }) {
  const [f, setF] = useState(initial);
  const champ = (cle, label, aide) => (
    <div><label style={s.label}>{label}</label>
      <input value={f[cle]} disabled={enCours} style={s.input} placeholder={aide} inputMode={cle === "libelle" ? "text" : "decimal"}
        onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, [cle]: v })); }}/></div>
  );
  return (
    <div style={{ padding: "12px 14px", borderRadius: 14, border: `1px solid ${acc.border}`, background: acc.bg10, margin: "8px 0" }}>
      <div style={s.grille}>
        {champ("libelle", "Niveau *", "ex. RDC, R+1")}
        {champ("altitude", "Altitude Z (m)", "vide = inconnue")}
        {champ("epaisseur", "Épaisseur plancher (m)", "vide = inconnue")}
        {champ("hsp", "Hauteur sous plafond (m)", "vide = inconnue")}
      </div>
      {erreurs.length > 0 && <div style={{ ...s.erreur, marginTop: 8 }}>{erreurs.map((m, i) => <div key={i}>{m}</div>)}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
        <button onClick={onAnnuler} disabled={enCours} style={s.bouton(!enCours)}>Annuler</button>
        <button onClick={() => onValider(f)} disabled={enCours} style={s.boutonPrincipal(!enCours)}>{enCours ? "Enregistrement…" : libelleBouton}</button>
      </div>
    </div>
  );
}

export default function BlocBatiments({ T, acc, etudeId, lectureSeule = false, plans = null, statuts = null, rafraichir = 0, niveauOuvertId = null, onOuvrirPlan = null, onNiveauxCharges = null }) {
  const s = stylesPlanV2(T, acc);
  const [donnees, setDonnees] = useState({ charge: false, batiments: [], niveaux: [], erreurBat: null, erreurNiv: null });
  const [nouveauBat, setNouveauBat] = useState(null);               // texte du libellé, null = fermé
  // Édition en cours : { batimentId, niveauId (null = création), initial }.
  const [edition, setEdition] = useState(null);
  const [envoi, setEnvoi] = useState({ enCours: false, erreurs: [] });

  const charger = useCallback(async () => {
    setDonnees((d) => ({ ...d, charge: false }));
    const [b, n] = await Promise.all([listerBatiments(supabase, etudeId), listerNiveaux(supabase, etudeId)]);
    setDonnees({ charge: true, batiments: b.batiments, niveaux: n.niveaux, erreurBat: b.erreur, erreurNiv: n.erreur });
    if (!b.erreur && !n.erreur) onNiveauxCharges?.(b.batiments.flatMap((bat) => niveauxDuBatiment(n.niveaux, bat.id)), b.batiments);
  }, [etudeId, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); }, [charger]);

  const ajouterBatiment = async () => {
    if (!String(nouveauBat || "").trim()) { setEnvoi({ enCours: false, erreurs: ["Le nom du bâtiment est obligatoire (ex. « Bâtiment A »)."] }); return; }
    setEnvoi({ enCours: true, erreurs: [] });
    const r = await creerBatiment(supabase, { etudeId, libelle: nouveauBat });
    if (r.erreur) { setEnvoi({ enCours: false, erreurs: [`Création du bâtiment impossible : ${r.erreur}`] }); return; }
    setEnvoi({ enCours: false, erreurs: [] });
    setNouveauBat(null);
    await charger();
  };

  const enregistrerNiveau = async (form) => {
    const v = validerNiveau(form);
    if (!v.ok) { setEnvoi({ enCours: false, erreurs: v.erreurs }); return; }
    setEnvoi({ enCours: true, erreurs: [] });
    const r = edition.niveauId
      ? await modifierNiveau(supabase, edition.niveauId, v.valeurs)
      : await creerNiveau(supabase, { etudeId, batimentId: edition.batimentId, ...v.valeurs,
          ordre: niveauxDuBatiment(donnees.niveaux, edition.batimentId).length });
    if (r.erreur) { setEnvoi({ enCours: false, erreurs: [`Enregistrement du niveau impossible : ${r.erreur}`] }); return; }
    setEnvoi({ enCours: false, erreurs: [] });
    setEdition(null);
    await charger();
  };

  const ouvrirEdition = (batimentId, niveau = null) => {
    setEnvoi({ enCours: false, erreurs: [] });
    setEdition({
      batimentId, niveauId: niveau?.id || null,
      initial: niveau ? {
        libelle: niveau.libelle || "", altitude: metresVersSaisie(niveau.altitude_m),
        epaisseur: metresVersSaisie(niveau.epaisseur_plancher_m), hsp: metresVersSaisie(niveau.hsp_m),
      } : NIVEAU_VIDE,
    });
  };

  const valeur = (v) => afficherMetres(v) ?? <span style={s.inconnu}>inconnue</span>;
  const formOuvert = (batimentId, niveauId) => edition && edition.batimentId === batimentId && edition.niveauId === niveauId;

  return (
    <div style={s.card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={s.titre}>Bâtiments et niveaux</div>
        {!lectureSeule && nouveauBat === null && donnees.charge && !donnees.erreurBat && (
          <button onClick={() => { setNouveauBat(""); setEnvoi({ enCours: false, erreurs: [] }); }} style={s.boutonPrincipal()}><Icon as={Plus} size={14}/> Ajouter un bâtiment</button>
        )}
      </div>
      {lectureSeule && <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 8 }}>Étude archivée : consultation seule.</div>}

      {nouveauBat !== null && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", padding: "12px 14px", borderRadius: 14, border: `1px solid ${acc.border}`, background: acc.bg10, marginBottom: 10 }}>
          <div style={{ flex: 1, minWidth: 200 }}><label style={s.label}>Nom du bâtiment *</label>
            <input value={nouveauBat} disabled={envoi.enCours} style={s.input} placeholder="ex. Bâtiment A, Corps principal" onChange={(e) => setNouveauBat(e.target.value)}/></div>
          <button onClick={() => setNouveauBat(null)} disabled={envoi.enCours} style={s.bouton(!envoi.enCours)}>Annuler</button>
          <button onClick={ajouterBatiment} disabled={envoi.enCours} style={s.boutonPrincipal(!envoi.enCours)}>{envoi.enCours ? "Création…" : "Créer le bâtiment"}</button>
          {envoi.erreurs.length > 0 && <div style={{ ...s.erreur, width: "100%" }}>{envoi.erreurs.map((m, i) => <div key={i}>{m}</div>)}</div>}
        </div>
      )}

      {!donnees.charge ? (
        <div style={s.vide}>Chargement…</div>
      ) : donnees.erreurBat ? (
        <div style={s.erreur}>Bâtiments illisibles ({donnees.erreurBat}) : ils ne peuvent pas être affichés.
          <button onClick={charger} style={{ ...s.bouton(), marginLeft: 8 }}>Réessayer</button></div>
      ) : donnees.batiments.length === 0 ? (
        <div style={s.vide}>Aucun bâtiment dans cette étude pour l'instant.</div>
      ) : (
        <>
          {donnees.erreurNiv && (
            <div style={{ ...s.erreur, marginBottom: 8 }}>Niveaux illisibles ({donnees.erreurNiv}) : ils ne peuvent pas être affichés.
              <button onClick={charger} style={{ ...s.bouton(), marginLeft: 8 }}>Réessayer</button></div>
          )}
          {donnees.batiments.map((b) => {
            const niveaux = niveauxDuBatiment(donnees.niveaux, b.id);
            return (
              <div key={b.id} style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 800, fontSize: 14.5 }}>{b.libelle}</div>
                  {!lectureSeule && !donnees.erreurNiv && !edition && (
                    <button onClick={() => ouvrirEdition(b.id)} style={s.boutonDiscret}><Icon as={Plus} size={12}/> Ajouter un niveau</button>
                  )}
                </div>
                {formOuvert(b.id, null) && (
                  <FormNiveau s={s} T={T} acc={acc} initial={edition.initial} enCours={envoi.enCours} erreurs={envoi.erreurs}
                    onAnnuler={() => setEdition(null)} onValider={enregistrerNiveau} libelleBouton="Créer le niveau"/>
                )}
                {donnees.erreurNiv ? null : niveaux.length === 0 ? (
                  <div style={{ ...s.vide, marginTop: 6 }}>Aucun niveau pour ce bâtiment.</div>
                ) : (
                  <div style={{ overflowX: "auto", marginTop: 6 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
                      <thead><tr>
                        <th style={s.th}>Niveau</th><th style={s.th}>Altitude Z</th><th style={s.th}>Épaisseur plancher</th><th style={s.th}>Hauteur sous plafond</th>{plans && <th style={s.th}>Plan</th>}<th style={s.th}></th>
                      </tr></thead>
                      <tbody>
                        {niveaux.map((n) => (
                          <React.Fragment key={n.id}>
                            <tr>
                              <td style={{ ...s.td, fontWeight: 700 }}>{n.libelle}</td>
                              <td style={s.td}>{valeur(n.altitude_m)}</td>
                              <td style={s.td}>{valeur(n.epaisseur_plancher_m)}</td>
                              <td style={s.td}>{valeur(n.hsp_m)}</td>
                              {plans && <td style={s.td} data-plan-v2-plan-niveau={n.id}>
                                {!plans.charge ? "…" : plans.erreur ? <span style={s.inconnu}>inconnu</span>
                                  : plans.parNiveau[n.id] ? `version ${plans.parNiveau[n.id].version}` : <span style={s.inconnu}>aucun plan</span>}
                                {plans.parNiveau?.[n.id] && statuts?.charge && (
                                  <div style={{ marginTop: 3 }}>{statuts.erreur || !statuts.parNiveau[n.id] ? <span style={s.inconnu}>géométrie : statut inconnu</span>
                                    : <Pastille statut={statuts.parNiveau[n.id].geometry.status} prefixe="Géométrie "/>}</div>
                                )}
                                {onOuvrirPlan && (
                                  <div><button onClick={() => onOuvrirPlan(n)} data-plan-v2-ouvrir-plan={n.id}
                                    style={plans.parNiveau?.[n.id] || lectureSeule || !plans.charge || plans.erreur
                                      ? { ...s.choixDiscret(niveauOuvertId === n.id), marginTop: 4 }
                                      : { ...s.boutonPrincipal(), minHeight: 32, padding: "4px 10px", fontSize: 12, marginTop: 4 }}>
                                    <Icon as={IconePlan} size={12}/> {plans.parNiveau?.[n.id] ? "Voir le plan" : lectureSeule ? "Plan" : "Importer le relevé"}
                                  </button></div>
                                )}
                              </td>}
                              <td style={{ ...s.td, textAlign: "right" }}>
                                {!lectureSeule && !edition && (
                                  <button onClick={() => ouvrirEdition(b.id, n)} style={s.boutonDiscret}><Icon as={Pencil} size={12}/> Modifier</button>
                                )}
                              </td>
                            </tr>
                            {formOuvert(b.id, n.id) && (
                              <tr><td colSpan={plans ? 6 : 5} style={{ padding: 0 }}>
                                <FormNiveau s={s} T={T} acc={acc} initial={edition.initial} enCours={envoi.enCours} erreurs={envoi.erreurs}
                                  onAnnuler={() => setEdition(null)} onValider={enregistrerNiveau} libelleBouton="Enregistrer"/>
                              </td></tr>
                            )}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
