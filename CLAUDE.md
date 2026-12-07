@AGENTS.md

## Refonte de l'expérience (décembre 2026)

Contexte, utilisateurs, règles et commandes : `docs/agents/CONTEXTE-1002-PATTES.md`. Les agents de `.claude/agents/` le lisent en premier ; l'agent principal aussi, avant tout travail de refonte.

Quel outil pour quelle tâche :

| Tâche | Skills | Agents |
|---|---|---|
| Diagnostiquer les frictions | `design-critique`, `web-design-guidelines` | `persona-walkthrough`, `ux-researcher` |
| Réorganiser menus et paramètres | `information-architecture` | `ux-architect`, `product-manager` |
| Proposer des pistes visuelles, maquettes | `frontend-design`, `interface-design`, `ui-ux-pro-max`, `anti-ui-slop` | `ui-designer`, `brand-guardian` |
| Poser le système de design (variables, composants) | `tailwind-design-system`, `design-system`, `better-typography` | `ux-architect`, `software-architect` |
| Page de réservation, formulaires | `form-design`, `ux-copy`, `anti-ui-slop` | `ui-finish-gate-reviewer` |
| Textes d'interface | `ux-copy` | `brand-guardian` |
| Responsive, téléphone, tablette | `responsive-design` | `evidence-collector` |
| Code Next.js et React | `next-best-practices`, `vercel-react-best-practices` | `frontend-developer`, `code-reviewer` |
| Tests | `playwright-best-practices`, `playwright-cli` | `test-automation-engineer` |
| Accessibilité, performance | `accessibility`, `core-web-vitals` | `accessibility-auditor`, `performance-benchmarker` |
| Avant une livraison aux testeurs | `security-review` | `reality-checker`, `ai-generated-code-auditor`, `privacy-engineer` |

Les agents rendent compte ; l'agent principal commite, et pousse ou déploie seulement sur demande de Loïc.

## Économiser l'usage (décision de Loïc, 2026-12-07)

- Agents : modèle et effort fixés dans leur en-tête (`.claude/agents/*.md`) — Sonnet moyen par défaut, Sonnet élevé pour les relectures, Opus seulement pour sécurité, données personnelles, architecture et verdict de mise en service. Au plus 3 agents à la fois, et seulement à la demande de Loïc.
- Préférer une recherche ciblée (Grep, lecture d'un passage) à la lecture de fichiers entiers ; ne pas relire ce qui vient d'être modifié.
- Tests : lots ciblés (`npm run test:e2e:rapide -- <specs>`, `test:e2e:echecs`) ; la suite complète seulement avant une livraison.
- Rapports à Loïc courts : ce qui est fait, ce qui reste, les questions.
