// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — import du relevé iMapper (DXF) pour un niveau.
//
// Étapes (reprises de l'espace Relevé de Profero Plan) :
//   1. dépôt du fichier (empreinte sha256 : le même fichier redéposé sur ce
//      niveau réutilise l'existant) ;
//   2. lecture par le moteur dans un Web Worker (≈ 10 s pour 5 700 éléments,
//      la page reste utilisable) ;
//   3. enregistrement de la tentative (réussie ou en échec, avec son erreur) ;
//   4. cas à trancher : unité inconnue → mm / cm / m puis relance ; plusieurs
//      plans → liste G1, G2… et relance sur le plan choisi ; correspondance
//      des calques (ex. A-AREA = pièce) → relance avec `correspondance`
//      (reprise de l'import du plan courant, lue dans sa clé d'options) ;
//      relevé iMapper reconnu (signature de ses calques, profilImapper.mjs) et
//      rien de saisi → correspondance iMapper appliquée d'office, annoncée,
//      préremplie et modifiable ; une correspondance saisie garde la priorité ;
//   5. version de plan origine IMPORT avec l'état produit par le moteur ;
//   6. PDF iMapper « pour les devis » (facultatif, projet plan-decoupe-premiers-
//      retours, tâche 2) : choisi avec le DXF, il est transmis avec le plan
//      importé (`onImporte({ …, pdf })`) ; choisi seul sur un niveau qui a déjà
//      un plan, il est transmis tout de suite (`onPdf`). Lecture et envoi :
//      BlocPdfImapper.jsx. DXF seul : rien ne change.
// Écritures : src/Division/donnees/ uniquement (tables division_*, chemin
// division/ du stockage des documents de chantier).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from "react";
import { Upload, Check, Loader } from "lucide-react";
import { Icon } from "../../../ui";
import { supabase } from "../../../supabase";
import { enregistrerFichierSource } from "../../donnees/planDonnees.js";
import { enregistrerTentativeImport, enregistrerVersionImport } from "../../donnees/importDonnees.js";
import { UNITES_PROPOSEES, optionsImport, optionsDeCle, calquesDuRapport, cleOptions, choixPlanNecessaire, groupesPlans, uniteDemandee, texteErreur, resumeVersionImport, separerCorrespondance, texteProfilImapper } from "./importPlan.js";
import { lancerImportDxf } from "./lancerImport.js";
import { TablePlans } from "./RapportImport.jsx";
import CorrespondanceCalques from "./CorrespondanceCalques.jsx";

const ETAPES = [
  { cle: "depot", libelle: "Dépôt du fichier" },
  { cle: "calcul", libelle: "Lecture du DXF par le moteur (≈ 10 s pour un gros relevé)" },
  { cle: "enregistrement", libelle: "Enregistrement de l'import et du plan" },
];

function Progression({ T, etape, debut }) {
  const [maintenant, setMaintenant] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setMaintenant(Date.now()), 500); return () => clearInterval(t); }, []);
  const rang = ETAPES.findIndex((e) => e.cle === etape);
  return (
    <div data-plan-v2-progression={etape} style={{ marginTop: 8, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }}>
      {ETAPES.map((e, i) => (
        <div key={e.cle} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: i > rang ? T.textSub : T.text, fontWeight: i === rang ? 700 : 400 }}>
          <Icon as={i < rang ? Check : Loader} size={14} style={{ opacity: i > rang ? 0.4 : 1 }}/>{e.libelle}
        </div>
      ))}
      <progress style={{ width: "100%", marginTop: 8 }} aria-label="Import en cours"/>
      <div style={{ fontSize: 12, color: T.textSub }}>En cours depuis {Math.max(0, Math.round((maintenant - debut) / 1000))} s — vous pouvez continuer à consulter la page.</div>
    </div>
  );
}

/**
 * etude : ligne division_etudes ; niveau : ligne division_niveaux ;
 * versionCourante : version courante du niveau (null = aucun plan) ;
 * importCourant : ligne division_imports de ce plan (options et calques repris) ;
 * onImporte({ version, etat, importLigne, fichier, message }) : nouveau plan à afficher.
 * fichierPropose : DXF de la visite terrain du bien (« Importer le plan de la visite »),
 * présélectionné ; l'import ne part qu'au clic sur « Lancer l'import », comme un fichier choisi.
 * pdfPropose : PDF iMapper de la visite ({ fichier, existant }), présélectionné avec le DXF.
 */
export default function BlocImport({ s, T, etude, niveau, versionCourante, importCourant = null, onImporte, fichierPropose = null, pdfPropose = null, onPdf = null }) {
  const [fichier, setFichier] = useState(null);       // File choisi
  const [source, setSource] = useState(null);         // ligne division_fichiers_sources
  const [etat, setEtat] = useState({ etape: "repos" }); // repos | depot | calcul | enregistrement | unite | choixPlan | erreur | fini
  const [unite, setUnite] = useState("");
  const [options, setOptions] = useState(() => optionsDeCle(importCourant?.cle_options));
  // Correspondance SAISIE par l'utilisateur (prioritaire) et correspondance iMapper appliquée d'office.
  const [correspondance, setCorrespondance] = useState(() => separerCorrespondance(optionsDeCle(importCourant?.cle_options).correspondance).saisie);
  const [correspondanceAuto, setCorrespondanceAuto] = useState(() => separerCorrespondance(optionsDeCle(importCourant?.cle_options).correspondance).auto);
  const [rapportLu, setRapportLu] = useState(null);   // rapport de la dernière lecture (calques du fichier)
  const [voirCalques, setVoirCalques] = useState(false);
  const entree = useRef(null);
  const entreePdf = useRef(null);
  const [pdf, setPdf] = useState(null);               // { fichier, existant } : PDF iMapper à joindre
  const occupe = ["depot", "calcul", "enregistrement"].includes(etat.etape);

  // Plan courant (re)lu : ses options (correspondance, plan choisi) servent de point de départ.
  useEffect(() => {
    if (fichier) return;
    const o = optionsDeCle(importCourant?.cle_options);
    const c = separerCorrespondance(o.correspondance);
    setOptions({ ...o, correspondance: c.saisie }); setCorrespondance(c.saisie); setCorrespondanceAuto(c.auto);
  }, [importCourant?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // DXF de la visite terrain proposé : présélectionné, rien n'est lancé sans clic.
  useEffect(() => { if (fichierPropose) choisirFichier(fichierPropose); }, [fichierPropose]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pdfPropose) setPdf(pdfPropose); }, [pdfPropose]);
  // PDF seul sur un niveau qui a déjà un plan : transmis tout de suite ; avec un DXF choisi : gardé pour la fin de l'import.
  const choisirPdf = (f) => { if (!f) return; if (versionCourante && !fichier) { setPdf(null); onPdf?.({ fichier: f, existant: null }); } else setPdf({ fichier: f, existant: null }); };
  const choisirFichier = (f) => { setFichier(f || null); setSource(null); setUnite(""); setRapportLu(null); setCorrespondanceAuto(null); setOptions(optionsImport({ correspondance })); setEtat({ etape: "repos" }); };
  const rapport = rapportLu || importCourant?.rapport || null;
  const calques = calquesDuRapport(rapport);
  const sansPiece = rapport && !(rapport.elements_by_type?.ROOM);

  const creerVersion = async (resultat, importLigne, src, infoFichier) => {
    setEtat((e) => ({ ...e, etape: "enregistrement" }));
    const v = await enregistrerVersionImport(supabase, {
      etudeId: etude.id, niveauId: niveau.id, importLigne, etat: resultat.etat, versionCourante,
      resume: resumeVersionImport(resultat.import, src.nom_origine),
    });
    if (v.erreur || !v.version) { setEtat({ etape: "erreur", message: v.conflit ? v.erreur : `Plan calculé mais non enregistré : ${v.erreur || "réponse vide"}` }); return; }
    const message = [infoFichier, v.deja ? "Ce relevé est déjà le plan courant de ce niveau : rien n'a été réécrit." : `Version ${v.version.version} du plan enregistrée.`].filter(Boolean).join(" ");
    setEtat({ etape: "fini", message });
    onImporte({ version: v.version, etat: resultat.etat, importLigne, fichier: src, message, pdf });
    setPdf(null);
  };

  const lancer = async (opts) => {
    if (!fichier) return;
    // profilAuto : relevé iMapper reconnu sans correspondance saisie → réglage iMapper (appliqué dans le worker).
    const o = { ...optionsImport(opts), profilAuto: true };
    setOptions(optionsImport(opts));
    const debut = Date.now();
    let src = source, infoFichier = null;
    if (!src) {
      setEtat({ etape: "depot", debut });
      const f = await enregistrerFichierSource(supabase, { etudeId: etude.id, niveauId: niveau.id, fichier });
      if (f.erreur || !f.fichier) { setEtat({ etape: "erreur", message: `Dépôt du fichier impossible : ${f.erreur || "réponse vide"}` }); return; }
      src = f.fichier;
      setSource(src);
      if (f.deja) infoFichier = "Ce fichier (même empreinte) était déjà enregistré pour ce niveau : le fichier existant est réutilisé.";
    }
    setEtat({ etape: "calcul", debut });
    let octets;
    try { octets = await fichier.arrayBuffer(); } catch (e) { setEtat({ etape: "erreur", message: `Lecture du fichier impossible : ${e?.message || e}` }); return; }
    const resultat = await lancerImportDxf(octets, o);
    const auto = resultat?.profil?.correspondance || null;
    setCorrespondanceAuto(auto);
    if (resultat?.ok) { setRapportLu(resultat.import.rapport); setCorrespondance(o.correspondance); }
    setEtat({ etape: "enregistrement", debut });
    // Clé d'options = correspondance réellement appliquée (saisie, ou iMapper d'office).
    const t = await enregistrerTentativeImport(supabase, { etudeId: etude.id, fichierSourceId: src.id, cleOptions: cleOptions({ ...o, correspondance: o.correspondance || auto }), resultat });
    if (t.erreur || !t.import) { setEtat({ etape: "erreur", message: `Import calculé mais non enregistré : ${t.erreur || "réponse vide"}` }); return; }
    if (!resultat?.ok) {
      if (uniteDemandee(resultat?.erreur)) { setEtat({ etape: "unite", erreur: resultat.erreur, infoFichier }); return; }
      setEtat({ etape: "erreur", message: texteErreur(resultat?.erreur), infoFichier });
      return;
    }
    if (choixPlanNecessaire(resultat.import)) { setEtat({ etape: "choixPlan", resultat, importLigne: t.import, src, infoFichier }); return; }
    await creerVersion(resultat, t.import, src, infoFichier);
  };

  return (
    <div data-plan-v2-import={niveau.id}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input ref={entree} type="file" accept=".dxf" disabled={occupe} style={{ display: "none" }}
          onChange={(e) => choisirFichier(e.target.files?.[0])} data-plan-v2-fichier=""/>
        <button onClick={() => entree.current?.click()} disabled={occupe} data-plan-cible-action="importer-releve" style={versionCourante || (fichier && etat.etape === "repos") ? s.bouton(!occupe) : s.boutonPrincipal(!occupe)}>
          <Icon as={Upload} size={14}/> {versionCourante ? "Réimporter un relevé iMapper (DXF)" : "Importer le relevé iMapper (DXF)"}
        </button>
        {fichier && fichier === fichierPropose && <span style={{ fontSize: 13, fontWeight: 700 }} data-plan-v2-fichier-visite="">Plan de la visite terrain :</span>}
        {fichier && <span style={{ fontSize: 13 }}>Fichier : <b>{fichier.name}</b> ({Math.round(fichier.size / 1024).toLocaleString("fr-FR")} Ko)</span>}
        <input ref={entreePdf} type="file" accept=".pdf" disabled={occupe} style={{ display: "none" }} onChange={(e) => { choisirPdf(e.target.files?.[0]); e.target.value = ""; }} data-plan-v2-fichier-pdf=""/>
        {(fichier || versionCourante) && <button onClick={() => entreePdf.current?.click()} disabled={occupe} style={s.boutonDiscret} data-plan-v2-choisir-pdf="">
          {pdf ? "Changer le PDF iMapper" : "Joindre le PDF iMapper (photos, facultatif)"}</button>}
        {pdf && <span style={{ fontSize: 13 }} data-plan-v2-pdf-choisi="">PDF : <b>{pdf.fichier?.name || pdf.existant?.nom}</b>{pdf.existant ? " (visite terrain)" : ""} — lu et rangé par pièce après l'import du DXF</span>}
        {fichier && etat.etape === "repos" && <button onClick={() => lancer({ correspondance })} style={s.boutonPrincipal()} data-plan-v2-lancer="">Lancer l'import</button>}
        {calques.length > 0 && !occupe && (
          <button onClick={() => setVoirCalques(!voirCalques)} style={s.boutonDiscret} data-plan-v2-voir-correspondance="">
            {voirCalques ? "Masquer" : "Correspondance des calques"}{correspondance || correspondanceAuto ? ` (${Object.keys(correspondance || correspondanceAuto).length} déclaré${Object.keys(correspondance || correspondanceAuto).length > 1 ? "s" : ""}${correspondance ? "" : " automatiquement"})` : ""}
          </button>
        )}
      </div>
      <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>DXF texte uniquement (DWG et DXF binaire non pris en charge : exportez en DXF depuis iMapper). Le PDF « pour les devis » d'iMapper est facultatif : il nomme les pièces (« Pièce 1, 2… ») et apporte leurs photos.
        {versionCourante ? " Un nouvel import crée une nouvelle version du plan ; les versions précédentes restent conservées." : ""}</div>

      {calques.length > 0 && !occupe && (voirCalques || (sansPiece && etat.etape !== "choixPlan")) && (
        <CorrespondanceCalques s={s} T={T} calques={calques} valeur={correspondance || correspondanceAuto} auto={!correspondance && !!correspondanceAuto} onChange={setCorrespondance} enCours={occupe}
          peutRelancer={!!fichier} onRelancer={() => lancer({ ...options, correspondance })}/>
      )}
      {!correspondance && correspondanceAuto && !occupe && (
        <div style={{ fontSize: 13, marginTop: 8, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }} data-plan-v2-imapper-reconnu="">
          <b>{texteProfilImapper(correspondanceAuto)}</b>
          <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>
            iMapper range toujours ses pièces et ses murs sur les mêmes calques : rien à régler. Le classement reste à vérifier sur le plan
            (murs porteurs : inconnus tant qu'ils ne sont pas renseignés). Pour changer ce réglage, ouvrez « Correspondance des calques ».
          </div>
        </div>
      )}
      {correspondance && !occupe && (
        <div style={{ fontSize: 12, color: T.textSub, marginTop: 8 }} data-plan-v2-correspondance-active="">
          Correspondance appliquée au prochain import : {Object.entries(correspondance).map(([k, v]) => `${k} = ${v}`).join(", ")}
        </div>
      )}

      {occupe && <Progression T={T} etape={etat.etape} debut={etat.debut || Date.now()}/>}

      {etat.infoFichier && !occupe && <div style={{ fontSize: 13, color: T.textSub, marginTop: 8 }}>{etat.infoFichier}</div>}

      {etat.etape === "unite" && (
        <div data-plan-v2-unite="" style={{ marginTop: 8, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Le fichier n'indique pas son unité de dessin.</div>
          <div style={{ fontSize: 13, color: T.textSub, margin: "4px 0 8px" }}>{texteErreur(etat.erreur)} Choisissez l'unité dans laquelle le plan a été dessiné, puis relancez.</div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            {UNITES_PROPOSEES.map((u) => (
              <label key={u.valeur} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                <input type="radio" name={`unite-${niveau.id}`} value={u.valeur} checked={unite === u.valeur} onChange={() => setUnite(u.valeur)}/>{u.libelle}
              </label>
            ))}
            <button disabled={!unite} onClick={() => lancer({ ...options, unites: unite })} style={s.boutonPrincipal(!!unite)}>Relancer l'import</button>
          </div>
        </div>
      )}

      {etat.etape === "choixPlan" && (
        <div data-plan-v2-choix-plan="" style={{ marginTop: 8, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Ce fichier contient {groupesPlans(etat.resultat.import).length} plans distincts.</div>
          <div style={{ fontSize: 13, color: T.textSub, margin: "4px 0 8px" }}>
            Un niveau ne doit contenir qu'un plan (la validation de la géométrie l'exige). Choisissez le plan de ce niveau : l'import est relancé sur ce plan seul.
          </div>
          <TablePlans s={s} T={T} groupes={groupesPlans(etat.resultat.import)} onChoisir={(g) => lancer({ ...options, groupePlan: g })}/>
          <div style={{ marginTop: 8 }}>
            <button onClick={() => creerVersion(etat.resultat, etat.importLigne, etat.src, etat.infoFichier)} style={s.boutonDiscret}>
              Garder tous les plans ensemble (vue d'ensemble : la géométrie ne pourra pas être validée)
            </button>
          </div>
        </div>
      )}

      {etat.etape === "erreur" && (
        <div data-plan-v2-erreur="" style={{ ...s.erreur, marginTop: 8 }}>
          {etat.message}
          {fichier && <button onClick={() => lancer(options)} style={{ ...s.boutonDiscret, marginLeft: 8 }}>Réessayer</button>}
        </div>
      )}
      {etat.etape === "fini" && <div style={{ ...s.succes, marginTop: 8 }}>{etat.message}</div>}
    </div>
  );
}
