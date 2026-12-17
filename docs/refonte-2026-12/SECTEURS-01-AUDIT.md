# Secteurs d'intervention : audit de l'existant (2026-12-17)

Audit avant la refonte « Tournées → Secteurs d'intervention ». Faits lus dans le code de la branche `chantier-stabilite-ui` ; les hypothèses sont marquées comme telles.

## Ce qui existe déjà (faits observés)

| Élément | Fonctionnement actuel | Problème identifié | Solution envisagée | Fichiers |
|---|---|---|---|---|
| **Zone** (modèle `Zone`) | Nom, liste de communes et codes postaux (`City`), centre et rayon facultatifs (`centerLatitude`, `centerLongitude`, `radiusKm`) | Pas de contour administratif, pas d'archivage, pas de version | **À améliorer** : devient le « secteur ». Ajouter type (rayon, commune, département, région), code INSEE, contour simplifié, archivage | `prisma/schema.prisma`, `src/components/tours/zone-modal.tsx`, `zones-panel.tsx` |
| **Tour** (modèle `Tour`) | Modèle de tournée : récurrence (une fois, chaque semaine, toutes les deux semaines, chaque mois), jour, date, heures de début et de fin, zones, statut actif ou inactif, nombre d'arrêts max | Pensé comme itinéraire ; pas de publication, pas de politique prioritaire ou exclusive, pas de date de fin de récurrence | **À améliorer** : devient « l'intervention planifiée ». Ajouter publication, politique, fin de récurrence, exceptions d'occurrence | `src/lib/tours.ts`, `tours-actions.ts`, `tour-schedule.ts`, `src/components/tours/tour-modal.tsx` |
| **TourRun / TourStop** | Journée concrète avec départ, arrivée, arrêts ordonnés, itinéraire calculé, optimisation, mode en direct | C'est la partie « itinéraire » que la refonte abandonne | **À remplacer** puis **à masquer** : données gardées en lecture seule, aucune suppression | `tour-run-*.tsx` (9 composants), `tour-runs*.ts`, `tour-run-generation.ts`, `tour-maps.ts` |
| **Suggestions de tournée** dans la réservation | Après la saisie de l'adresse, propose jusqu'à 4 tournées, 2 dates, 3 créneaux chacune ; les créneaux sont ceux du calendrier normal, revérifiés à l'envoi | Encart séparé du calendrier ; repose sur une zone trouvée côté navigateur ; une recommandation, jamais une restriction | **À améliorer** : marquer les dates dans le calendrier existant (« Dans votre secteur »), calcul de la zone côté serveur | `src/lib/tour-suggestions.ts`, `tour-suggestion-rules.ts`, `src/components/booking/tour-suggestion-panel.tsx`, `details-step.tsx`, `calendar-month.tsx` |
| **Rattachement rendez-vous ↔ tournée** | Déduit, sans colonne : un rendez-vous à domicile appartient à une tournée s'il tombe le bon jour et que sa ville, son code postal ou sa position relève d'une zone | Sans lien enregistré, modifier une zone change le passé | **À décider** (voir questions) : garder la déduction ou ajouter `Appointment.interventionId` |
| **Appartenance à une zone** | `findMatchingZone` : nom de ville, **ou** code postal, **ou** distance au centre ≤ rayon | La comparaison par nom de ville ou code postal est celle que le cahier des charges écarte | **À améliorer** : coordonnées d'abord (distance ou contour réel), texte seulement pour une suggestion préliminaire | `src/lib/booking-validation.ts:57-95` |
| **Frais de déplacement par zone** | `Service.zoneFees` indexé par **nom** de zone | Renommer une zone fait perdre son tarif | **À conserver**, avec correction : indexer par identifiant lors de la migration | `booking-validation.ts:97`, `services-actions.ts` |
| **Secteur habituel** | `BusinessProfile.serviceArea*` (lieu, coordonnées, rayon) ; hors secteur, la page publique **avertit sans bloquer** (décision C4) ; le serveur ne vérifie pas | Rien ne protège un secteur exclusif aujourd'hui | **À conserver** ; ajouter le contrôle serveur du mode exclusif | `src/lib/service-area.ts`, `details-step.tsx:124-128` |
| **Recherche géographique** | Adresses (IGN Géoplateforme), communes avec codes postaux et département, départements, régions (geo.api.gouv.fr), sans clé | Déjà ce qu'il faut, communes homonymes distinguées | **À conserver** et réutiliser tel quel | `src/lib/geo-search.ts`, `src/app/api/address-search/route.ts` |
| **Contours administratifs** | Commune (geo.api.gouv.fr), département et région (IGN Admin Express), simplifiés et mis en cache ; `pointInGeometry` existe | Route réservée aux comptes connectés, contour non enregistré | **À conserver** : copier le contour simplifié dans le secteur à l'enregistrement, pour vérifier la réservation sans appel extérieur | `src/app/api/territory/route.ts`, `src/lib/geo.ts:71` |
| **Carte** | Leaflet (`real-map.tsx`), rayon et contours déjà dessinés sur la carte clients, regroupement des points | Aucun | **À conserver** : la même carte sert les secteurs | `src/components/tours/real-map.tsx`, `clients-map.tsx` |
| **Agenda** | Les tournées actives apparaissent comme blocs dans les vues jour et semaine (`tourRunsOnDate`) et dans le panneau latéral | Bloc présenté comme une tournée | **À améliorer** : bandeau discret « Yvetot et alentours · 9 h–17 h » cliquable | `src/components/agenda/agenda-view.tsx:390-405`, `agenda-side-panel.tsx`, `month-calendar-view.tsx` |
| **Disponibilités** | Horaires, fermetures (jours ou heures), ouvertures exceptionnelles, cabinet et domicile séparés | Les tournées n'ouvrent aucune plage : elles ne font que recommander | **À améliorer** : une intervention publiée hors horaires ouvre la plage à domicile (comme une ouverture exceptionnelle) et ferme le cabinet sur la même plage | `src/lib/availability.ts`, `booking-validation.ts` |
| **Module** | Clé `TOURS` (« Tournées et carte ») qui ouvre aussi la carte clients | Renommer le module ne doit pas couper la carte | **À conserver** (clé interne inchangée), libellé renommé | `src/lib/modules.ts:16-21` |
| **Navigation** | « Tournées » dans le menu latéral et la barre du bas sur téléphone, route `/dashboard/tournees` | Nom à changer | **À remplacer** : « Secteurs », route `/dashboard/secteurs`, ancienne route redirigée | `mobile-bottom-nav.tsx:34`, menu latéral |

## Cloisonnement et sécurité (faits observés)

- Toutes les tables concernées portent `organizationId`, et les requêtes passent par `currentDb()` ou, pour la page publique, `dbForSlug(slug)`.
- La réservation publique revérifie à l'envoi le créneau, le mode, l'ouverture manuelle et les créneaux déjà pris (`submitPublicBookingAction`, `appointments-actions.ts:1343`).
- **Elle ne vérifie aucune contrainte géographique.** C'est le point à ajouter pour le mode exclusif.

## Hypothèses à vérifier

- **Données de production des tournées : volume inconnu.** La base de production n'est pas accessible depuis ce poste.
  - La migration gardera tout : rien n'est supprimé ni converti de force.
  - Les anciennes journées d'itinéraire (`TourRun`) restent en lecture seule.
- Temps de trajet : `tour-timing.ts` et `tour-maps.ts` calculent des trajets routiers pour les itinéraires. À vérifier s'ils sont assez fiables pour avertir entre deux secteurs ; sinon, marge manuelle.

## Plan proposé, par lots

1. **Données** (une migration, non destructive) :
   - Secteur (`Zone`) : type, code officiel, contour, archivage, version.
   - Intervention (`Tour`) : publication, politique, fin de récurrence, occurrences modifiées.
   - Frais de déplacement indexés par identifiant de zone.
   - Lien facultatif `Appointment.interventionId`.
2. **Règles serveur** : une seule fonction « cette adresse est-elle dans ce secteur ? » (distance ou contour), utilisée par la carte, la réservation, l'agenda et le contrôle final. Moteur de disponibilités : ouverture et priorité des interventions publiées, exclusivité vérifiée à l'envoi.
3. **Page Secteurs** (maquette à valider d'abord) : onglets « Interventions planifiées » et « Mes secteurs », carte à droite, parcours « Planifier une intervention » en 4 étapes.
4. **Réservation** : dates marquées dans le calendrier existant, message « Pauline intervient bientôt dans votre secteur », recalcul au changement d'adresse.
5. **Agenda** : bandeau d'intervention, rattachement des rendez-vous, avertissement en cas de rendez-vous manuel hors secteur exclusif.
6. **Ancien module** : masquage des écrans d'itinéraire, redirection `/dashboard/tournees` vers `/dashboard/secteurs`, données gardées.
7. **Tests** : unitaires (géométrie, limites, exclusivité), e2e (parcours pro et public), largeurs 360 à 1920 px.
