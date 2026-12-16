// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — bâtiments et niveaux d'une étude.
// Un niveau porte : libellé, altitude Z, épaisseur de plancher, hauteur sous
// plafond (en mètres). Vide = inconnu : affiché « inconnue », jamais 0
// (règles de saisie : saisieNiveau.mjs). Écritures : division_batiments et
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
import { validerNiveau, metresVersSaisie, niveauxDuBatiment } from "./saisieNiveau.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import CarteNiveau, { GRILLE_CARTES } from "./etude/CarteNiveau.jsx";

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

  const formOuvert = (batimentId, niveauId) => edition && edition.batimentId === batimentId && edition.niveauId === niveauId;

  return (
    <div style={s.card}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={s.titre}>Bâtiments et niveaux</div>
        {!lectureSeule && nouveauBat === null && donnees.charge && !donnees.erreurBat && (
          <button onClick={() => { setNouveauBat(""); setEnvoi({ enCours: false, erreurs: [] }); }} style={donnees.batiments.length === 0 ? s.boutonPrincipal() : s.bouton()} data-plan-v2-ajouter-batiment=""><Icon as={Plus} size={14}/> Ajouter un bâtiment</button>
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
                    <button onClick={() => ouvrirEdition(b.id)} style={niveaux.length === 0 ? s.boutonPrincipal() : s.bouton()} data-plan-v2-ajouter-niveau={b.id}><Icon as={Plus} size={13}/> Ajouter un niveau</button>
                  )}
                </div>
                {formOuvert(b.id, null) && (
                  <FormNiveau s={s} T={T} acc={acc} initial={edition.initial} enCours={envoi.enCours} erreurs={envoi.erreurs}
                    onAnnuler={() => setEdition(null)} onValider={enregistrerNiveau} libelleBouton="Créer le niveau"/>
                )}
                {donnees.erreurNiv ? null : niveaux.length === 0 ? (
                  <div style={{ ...s.vide, marginTop: 6 }}>Aucun niveau pour ce bâtiment.</div>
                ) : (
                  <div style={GRILLE_CARTES} data-plan-v2-cartes-niveaux={b.id}>
                    {niveaux.map((n) => formOuvert(b.id, n.id) ? (
                      <div key={n.id} style={{ gridColumn: "1 / -1" }}>
                        <FormNiveau s={s} T={T} acc={acc} initial={edition.initial} enCours={envoi.enCours} erreurs={envoi.erreurs}
                          onAnnuler={() => setEdition(null)} onValider={enregistrerNiveau} libelleBouton="Enregistrer"/>
                      </div>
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
