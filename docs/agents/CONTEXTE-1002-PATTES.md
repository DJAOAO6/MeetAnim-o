# Contexte 1002 Pattes — à lire par tout agent avant de travailler

*Fichier lu par les agents de `.claude/agents/`. Le tenir à jour quand une règle change.*

Ces 20 agents viennent du dépôt [agency-agents](https://github.com/msitarzewski/agency-agents) (licence MIT, copie dans `LICENSE-agency-agents`), version `6eb9263` du 2 décembre 2026. Ils ont été adaptés le 3 décembre 2026 : nom au format Claude Code, description en français, et en tête de chaque fiche les règles du projet et le rôle de l'agent. Le reste de chaque fiche est l'original, en anglais.

| Moment | Agents |
|---|---|
| Diagnostic | `persona-walkthrough`, `ux-researcher` |
| Réorganisation et design | `ux-architect`, `ui-designer`, `brand-guardian`, `ui-finish-gate-reviewer` |
| Cadrage | `product-manager`, `sprint-prioritizer`, `feedback-synthesizer` |
| Réalisation | `frontend-developer`, `software-architect`, `minimal-change-engineer`, `code-reviewer` |
| Vérification | `evidence-collector`, `accessibility-auditor`, `performance-benchmarker`, `test-automation-engineer`, `reality-checker` |
| Données et sécurité | `privacy-engineer`, `ai-generated-code-auditor` |

## Le produit

1002 Pattes est un logiciel de gestion pour les praticiens animaliers (ostéopathes et autres soignants d'animaux), souvent en exercice mixte : au cabinet et à domicile, en tournée. En ligne sur `app.1002pattes.fr`, hébergé chez Iridflow.

Ce qu'il fait :

- **Agenda** : jour, semaine, mois, année ; glisser-déposer, appui long au doigt ; visites de plusieurs animaux enchaînées.
- **Clients et animaux** : fiches, historique, photos, export des données d'un client.
- **Page de réservation publique** (`/reserver/<slug>`) : le propriétaire d'animal choisit la prestation, le lieu, le créneau, et envoie une demande que le praticien accepte.
- **Modules**, ouverts espace par espace depuis `/plateforme` (`src/lib/modules.ts`) : tournées et carte, rappels clients, statistiques, agendas externes (Google, Apple, Outlook), import de clients, équipe, page publique personnalisée.
- **Multi-comptes** : chaque professionnel a son espace, cloisonné en base (Row-Level Security). Un espace peut avoir plusieurs comptes (praticien, secrétariat, remplaçant).

## Les utilisateurs

1. **Le praticien en tournée** : sur son téléphone, entre deux consultations, souvent d'une main, parfois avec peu de réseau. Veut voir sa journée, déplacer un rendez-vous, retrouver un client, rédiger un compte rendu.
2. **Le praticien au cabinet** : sur ordinateur, prépare sa semaine, gère ses tournées, ses réglages, ses statistiques.
3. **Le secrétariat** : prend les rendez-vous, gère les demandes, n'a pas besoin des réglages.
4. **Le propriétaire d'animal** : sur téléphone le plus souvent, réserve en ligne une fois de temps en temps. Ne connaît pas le logiciel et ne doit rien avoir à apprendre.

## Le chantier en cours (décembre 2026)

Refonte de l'expérience. Demande de Loïc, le propriétaire du produit :

- refaire l'interface proprement : aligner, recentrer, simplifier ;
- réorganiser les menus et les paramètres pour réduire les frictions et que tout paraisse évident ;
- rendre tout plus adapté au téléphone et à la tablette ;
- **refaire la page de réservation**, qui « fait trop IA générative » : c'est **le visuel et la mise en page** qui posent problème — cartes partout, dégradés, tout centré et aéré de la même façon, « tous les sites et logiciels se ressemblent ». La page doit avoir une identité propre au métier, pas celle d'un gabarit.

Méthode décidée : **trois pistes de design présentées en maquettes**, Loïc en choisit une **avant** tout code.

**Version 1 la semaine du 7 décembre 2026**, pour le cabinet de Loïc et quelques confrères testeurs sur invitation. Pas d'ouverture publique (les CGU, le contrat de sous-traitance et les mentions légales ne sont pas prêts).

## Le code

- **Next.js 16** (Turbopack, `src/proxy.ts`, actions serveur), React, Tailwind CSS, **Prisma 7** avec PostgreSQL. Cette version de Next diffère de ce que tu connais : lis le guide concerné dans `node_modules/next/dist/docs/` avant d'écrire du code (règle d'`AGENTS.md`).
- Espace professionnel : `src/app/dashboard/*` (accueil, agenda, clients, tournées, carte, documents, rappels, prestations, statistiques, paramètres, compte, admin).
- Navigation : `src/components/layout/` (`sidebar-navigation.tsx`, `mobile-bottom-nav.tsx`). Décision du 7 octobre 2026 : menu à plat seulement dans le tiroir du téléphone ; sur ordinateur, catégories repliables.
- Paramètres : `src/components/settings/` (`settings-view.tsx` : Mon cabinet, Personnalisation, Disponibilités et rappels, Tournées, Intégrations).
- Réservation publique : `src/app/reserver/[slug]`, `src/components/booking/`.
- Composants de base : `src/components/ui/` (`Button`, `Card`, `Modal`, `Tabs`, `Icon`…). Les réutiliser plutôt qu'en créer de nouveaux.
- **Thèmes** : variables `--theme-*` dans `src/app/globals.css`, appliquées par `src/components/theme/dashboard-theme-provider.tsx`. Deux palettes (« 1002 Pattes », chaude, par défaut ; « classique ») × clair et sombre, plus une couleur personnalisable. Tout changement visuel doit tenir dans les quatre combinaisons ; le test `tests/accessibility-dashboard.spec.ts` vérifie les contrastes.
- Accès aux données : toujours par le client cloisonné (`currentDb()`, `dbForSlug()`), jamais une requête sans propriétaire.

## Commandes et règles de vérification

| Quoi | Commande |
|---|---|
| Serveur de développement | `npm run dev` (port 3000, base `animeo_dev`) |
| Tests de bout en bout | `npm run test:e2e` (port 3100, base `animeo_test`) ; un fichier : `npm run test:e2e -- tests/x.spec.ts` |
| Tests unitaires | `npm run test:unit` |
| Types et lint | `npx tsc --noEmit`, `npx eslint src tests --quiet` |

- **Jamais la production** : aucune requête vers `app.1002pattes.fr`, aucune base réelle. Pas de test de charge.
- Captures d'écran : dans `.claude/captures/` (ignoré par git). Ne jamais créer d'autre dossier dans le dépôt pour des fichiers temporaires : Tailwind lit tout dossier non ignoré.
- `next build` modifie `tsconfig.json` : le rétablir après.
- Les agents **ne commitent pas, ne poussent pas, ne déploient pas** : l'agent principal le fait, sur demande de Loïc. Ne jamais toucher `create-admin-account.tmp.ts`.

## Écrire pour 1002 Pattes

- Tout en **français**, dans l'interface comme dans les rapports.
- Textes d'interface : simples, concrets, du vocabulaire du métier (« consultation », « tournée », « compte rendu »), jamais de jargon technique ni d'anglicisme, jamais de formule marketing creuse.
- « Espace professionnel », pas « compte » ni « organisation », pour désigner le cabinet.
- Un rapport donne des faits vérifiables : fichier et ligne, capture, sortie de test. Ce qui n'a pas été vérifié est dit comme tel.

## Décisions du 7 décembre 2026

- Cahier des charges de la refonte : `docs/refonte-2026-12/05-CAHIER-DES-CHARGES-V3.md`. Direction proposée : « Ardoise affinée » (logo, terre cuite `#A9531C`, Inter et thèmes gardés ; clarifier plutôt qu'orner).
- Documents et Studio **retirés** : ne pas les proposer ni les refaire. Les pièces jointes des fiches clients et animaux restent.
- Un seul bouton flottant « + », le même sur téléphone, tablette et ordinateur (2026-12-23).

## Documents de référence

- `docs/audit-2026-10/` : audit d'octobre 2026 et état de chaque correctif (`05-CORRECTIFS.md`).
- `docs/DEPLOIEMENT.md` : procédure de déploiement.
- `docs/PLAN-MULTI-COMPTES.md`, `docs/TOURNEES-CARTOGRAPHIE.md`, `docs/RGPD-EFFACEMENT.md`.
