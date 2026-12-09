// Reprise de la tâche 5 (projet « Rapprochement factures ») : remplir
// commandes.numero_normalise pour les documents saisis AVANT la mise en ligne.
//
// NE PAS APPLIQUER sans l'accord de François (reprise de données = arrêt
// obligatoire, CLAUDE.md). Ce fichier n'est pas dans supabase/migrations/.
//
// Pourquoi un générateur plutôt qu'un SQL écrit à la main :
//  - la normalisation reste celle de l'appli (normaliserNumero, module
//    src/Renovation/rapprochementFactures.mjs) : aucune copie en SQL de la
//    logique, donc aucun risque d'écart entre la reprise et le rapprochement ;
//  - le SQL produit est figé (update … from (values …)) : ce qui est simulé
//    est exactement ce qui sera appliqué ;
//  - les vrais n° ne sont pas versés au dépôt : le SQL est régénéré à partir
//    de la base au moment d'appliquer (il tient compte des saisies faites
//    entre-temps, déjà remplies à l'enregistrement).
//
// Garde-fous du SQL produit :
//  - sauvegarde datée (id, fournisseur, n° saisi, ancienne valeur) avec la
//    policy profero_collaborateurs_seulement, AVANT toute écriture ;
//  - une ligne n'est écrite que si son fournisseur et son n° saisi (empreinte
//    md5) et son ancienne valeur n'ont pas changé depuis la génération ;
//  - nombre de lignes sauvegardées ET écrites = nombre attendu, sinon tout est
//    annulé (raise exception).
//
// Procédure :
//  1. Export (lecture seule) dans un fichier JSON :
//       select json_build_object(
//         'fournisseurs', (select json_agg(json_build_object('id',id,'regles',regles_numero)) from public.fournisseurs),
//         'commandes',    (select json_agg(json_build_object('id',id,'f',fournisseur_id,'n',doc_numero,'nn',numero_normalise)) from public.commandes)
//       ) j;
//  2. node docs/projets/rapprochement-factures-reprises/tache5-numero-normalise.mjs export.json AAAAMMJJ > reprise.sql
//  3. Simulation : begin; <reprise.sql> ; contrôles ; rollback;
//  4. Après accord : appliquer reprise.sql comme migration
//     (nom : AAAAMMJJhhmmss_reprise_commandes_numero_normalise).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { numeroNormalise } from "../../../src/Renovation/rapprochementFactures.mjs";

// Empreinte du document au moment de la génération : fournisseur + n° saisi.
// Même calcul côté SQL : left(md5(fournisseur_id::text || '|' || coalesce(doc_numero, '')), 12).
export const empreinte = (fournisseurId, docNumero) =>
  createHash("md5").update(`${fournisseurId}|${docNumero ?? ""}`, "utf8").digest("hex").slice(0, 12);
const lit = v => v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`;

/**
 * Lignes à écrire : documents rattachés à un fournisseur dont la valeur
 * calculée (règles du fournisseur) diffère de la valeur enregistrée.
 * Sans fournisseur : laissé vide (le rapprochement ne les considère pas, et un
 * rattachement ultérieur se recalcule à la volée).
 * @param {{fournisseurs: {id, regles}[], commandes: {id, f, n, nn}[]}} exp
 * @returns {{id, fournisseur_id, doc_numero, ancien, nouveau}[]}
 */
export function lignesReprise(exp) {
  const regles = new Map((exp.fournisseurs || []).map(f => [f.id, f.regles || {}]));
  const out = [];
  for (const c of exp.commandes || []) {
    if (!c.f) continue;
    const nouveau = numeroNormalise(c.n, regles.get(c.f) || {});
    const ancien = c.nn ?? null;
    if (nouveau === ancien) continue;
    out.push({ id: c.id, fournisseur_id: c.f, doc_numero: c.n ?? null, ancien, nouveau });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** SQL figé de la reprise (sauvegarde + garde-fous + écriture). */
export function genererSql(lignes, date) {
  if (!/^\d{8}$/.test(date)) throw new Error("date AAAAMMJJ attendue");
  const sauvegarde = `public.sauvegarde_${date}_commandes_numero_normalise`;
  const n = lignes.length;
  const valeurs = lignes.map(l =>
    `(${lit(l.id)},${lit(empreinte(l.fournisseur_id, l.doc_numero))},${lit(l.ancien)},${lit(l.nouveau)})`).join(",\n");
  return `-- Reprise tâche 5 (rapprochement factures) : commandes.numero_normalise.
-- Généré par docs/projets/rapprochement-factures-reprises/tache5-numero-normalise.mjs
-- avec normaliserNumero (src/Renovation/rapprochementFactures.mjs) et les règles
-- de n° de chaque fournisseur. ${n} ligne(s) attendue(s).
-- Sauvegarde : ${sauvegarde} (retour arrière : remettre numero_normalise = ancien).

create temporary table _reprise_t5 (
  id uuid primary key, empreinte text not null, ancien text, nouveau text
) on commit drop;
${n ? `insert into _reprise_t5 (id, empreinte, ancien, nouveau) values\n${valeurs};\n` : "-- Aucune ligne à reprendre.\n"}
create table ${sauvegarde} as
select c.id, c.fournisseur_id, c.doc_numero, c.numero_normalise as ancien, t.nouveau, now() as sauvegarde_le
  from public.commandes c join _reprise_t5 t on t.id = c.id;
alter table ${sauvegarde} enable row level security;
create policy profero_collaborateurs_seulement on ${sauvegarde}
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on ${sauvegarde}
  for select to authenticated using ((select not public.est_ouvrier()));

do $$
declare n int;
begin
  select count(*) into n from ${sauvegarde};
  if n <> ${n} then raise exception 'Reprise interrompue : % ligne(s) sauvegardée(s) au lieu de ${n}', n; end if;
  update public.commandes c set numero_normalise = t.nouveau
    from _reprise_t5 t
   where c.id = t.id
     and left(md5(c.fournisseur_id::text || '|' || coalesce(c.doc_numero, '')), 12) = t.empreinte
     and c.numero_normalise is not distinct from t.ancien;
  get diagnostics n = row_count;
  if n <> ${n} then raise exception 'Reprise interrompue : % ligne(s) écrite(s) au lieu de ${n} (document modifié depuis la génération ?)', n; end if;
end $$;
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const [fichier, date] = process.argv.slice(2);
  if (!fichier || !date) {
    console.error("Usage : node tache5-numero-normalise.mjs export.json AAAAMMJJ > reprise.sql");
    process.exit(1);
  }
  const brut = JSON.parse(readFileSync(fichier, "utf8"));
  process.stdout.write(genererSql(lignesReprise(brut.j ?? brut), date));
}
