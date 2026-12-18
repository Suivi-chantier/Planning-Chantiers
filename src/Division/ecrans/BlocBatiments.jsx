// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — bâtiments et niveaux d'une étude.
// Un niveau porte : libellé, étage (liste ; vide = « étage inconnu »), hauteur
// sous plafond, altitude Z et épaisseur de plancher (en mètres). Vide =
// inconnu : affiché « inconnue » (HSP « non mesurée »), jamais 0 (règles de
// saisie : saisieNiveau.mjs ; formulaire : etude/FormNiveau.jsx).
// Tant que la base n'a pas la colonne `etage`, le champ Étage est désactivé. Écritures : division_batiments et
// division_niveaux uniquement (src/Division/donnees/etudesDonnees.js).
// Une carte par niveau, groupées par bâtiment (etude/CarteNiveau.jsx, projet
// design-profero-plan, tâche 5) : hauteurs, version courante du plan (lue par
// EcranEtude), statut de la géométrie et une action principale « Importer le
// relevé » / « Ouvrir le plan » (onglet Plan de l'étude). Grille sur ordinateur,
// une colonne sur téléphone : aucune action hors écran. « Ajouter un bâtiment »
// et « Ajouter un niveau » sont pleins seulement quand c'est l'action attendue
// (aucun bâtiment, bâtiment sans niveau).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Icon } from "../../ui";
import { supabase } from "../../supabase";
import { listerBatiments, creerBatiment, listerNiveaux, creerNiveau, modifierNiveau } from "../donnees/etudesDonnees.js";
import { validerNiveau, metresVersSaisie, niveauxDuBatiment, etageVersSaisie } from "./saisieNiveau.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import CarteNiveau, { GRILLE_CARTES } from "./etude/CarteNiveau.jsx";
import FormNiveau from "./etude/FormNiveau.jsx";

const NIVEAU_VIDE = { libelle: "", etage: "", hsp: "", altitude: "", epaisseur: "" };

export default function BlocBatiments({ T, acc, etudeId, lectureSeule = false, plans = null, statuts = null, rafraichir = 0, niveauOuvertId = null, onOuvrirPlan = null, onNiveauxCharges = null, niveauxVisite = [], onHauteursPieces = null }) {
  const s = stylesPlanV2(T, acc);
  const [donnees, setDonnees] = useState({ charge: false, batiments: [], niveaux: [], etageDisponible: false, erreurBat: null, erreurNiv: null });
  const [nouveauBat, setNouveauBat] = useState(null);               // texte du libellé, null = fermé
  // Édition en cours : { batimentId, niveauId (null = création), initial }.
  const [edition, setEdition] = useState(null);
  const [envoi, setEnvoi] = useState({ enCours: false, erreurs: [] });

  const charger = useCallback(async () => {
    setDonnees((d) => ({ ...d, charge: false }));
    const [b, n] = await Promise.all([listerBatiments(supabase, etudeId), listerNiveaux(supabase, etudeId)]);
    setDonnees({ charge: true, batiments: b.batiments, niveaux: n.niveaux, etageDisponible: !!n.etageDisponible, erreurBat: b.erreur, erreurNiv: n.erreur });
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
    const { etage, ...hauteurs } = v.valeurs; // étage écrit seulement si la base a la colonne
    const valeurs = donnees.etageDisponible ? { ...hauteurs, etage } : hauteurs;
    const r = edition.niveauId
      ? await modifierNiveau(supabase, edition.niveauId, valeurs)
      : await creerNiveau(supabase, { etudeId, batimentId: edition.batimentId, ...valeurs,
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
        libelle: niveau.libelle || "", etage: etageVersSaisie(niveau.etage), altitude: metresVersSaisie(niveau.altitude_m),
        epaisseur: metresVersSaisie(niveau.epaisseur_plancher_m), hsp: metresVersSaisie(niveau.hsp_m),
      } : NIVEAU_VIDE,
    });
  };

  // Lien « Hauteurs par pièce » : niveau existant qui a un plan (onglet Plan › Contraintes).
  const niveauEdite = edition?.niveauId ? donnees.niveaux.find((n) => n.id === edition.niveauId) : null;
  const versHauteurs = niveauEdite && onHauteursPieces && plans?.charge && plans.parNiveau?.[niveauEdite.id] ? () => onHauteursPieces(niveauEdite) : null;
  const formOuvert = (batimentId, niveauId) => edition && edition.batimentId === batimentId && edition.niveauId === niveauId;
  const form = (libelleBouton) => (
    <FormNiveau s={s} T={T} acc={acc} initial={edition.initial} enCours={envoi.enCours} erreurs={envoi.erreurs}
      onAnnuler={() => setEdition(null)} onValider={enregistrerNiveau} libelleBouton={libelleBouton} etageDisponible={donnees.etageDisponible}
      autresEtages={niveauxDuBatiment(donnees.niveaux, edition.batimentId).filter((n) => n.id !== edition.niveauId).map((n) => n.etage)}
      niveauxVisite={niveauxVisite} onHauteursPieces={versHauteurs}/>
  );

  return (
    <div style={s.card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={s.titre}>Bâtiments et niveaux</div>
        {!lectureSeule && nouveauBat === null && donnees.charge && !donnees.erreurBat && (
          <button onClick={() => { setNouveauBat(""); setEnvoi({ enCours: false, erreurs: [] }); }} style={donnees.batiments.length === 0 ? s.boutonPrincipal() : s.bouton()} data-plan-v2-ajouter-batiment="" data-plan-cible-action="ajouter-batiment"><Icon as={Plus} size={14}/> Ajouter un bâtiment</button>
        )}
      </div>
      {lectureSeule && <div style={{ fontSize: 13, color: T.textSub, marginBottom: 8 }}>Étude archivée : consultation seule.</div>}

      {nouveauBat !== null && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", padding: "12px 16px", borderRadius: 14, border: `1px solid ${acc.border}`, background: acc.bg10, marginBottom: 8 }}>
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
              <div key={b.id} style={s.sectionTitre} data-plan-v2-batiment={b.id}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{b.libelle}</div>
                  {!lectureSeule && !donnees.erreurNiv && !edition && (
                    <button onClick={() => ouvrirEdition(b.id)} style={niveaux.length === 0 ? s.boutonPrincipal() : s.bouton()} data-plan-v2-ajouter-niveau={b.id} data-plan-cible-action="ajouter-niveau"><Icon as={Plus} size={13}/> Ajouter un niveau</button>
                  )}
                </div>
                {formOuvert(b.id, null) && form("Créer le niveau")}
                {donnees.erreurNiv ? null : niveaux.length === 0 ? (
                  <div style={{ ...s.vide, marginTop: 8 }}>Aucun niveau pour ce bâtiment.</div>
                ) : (
                  <div style={GRILLE_CARTES} data-plan-v2-cartes-niveaux={b.id}>
                    {niveaux.map((n) => formOuvert(b.id, n.id) ? (
                      <div key={n.id} style={{ gridColumn: "1 / -1" }}>{form("Enregistrer")}</div>
                    ) : (
                      <CarteNiveau key={n.id} T={T} s={s} niveau={n} plans={plans} statuts={statuts} lectureSeule={lectureSeule}
                        actif={niveauOuvertId === n.id} onOuvrirPlan={plans ? onOuvrirPlan : null}
                        onModifier={!lectureSeule && !edition ? () => ouvrirEdition(b.id, n) : null}/>
                    ))}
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
