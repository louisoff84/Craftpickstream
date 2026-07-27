# CraftpickStream Web

CraftpickStream est un site web qui capture un écran, une fenêtre ou un onglet
depuis le navigateur et diffuse le flux vers Twitch, Kick ou un serveur RTMP.

## Fonctions incluses

- Partage d'écran natif du navigateur avec aperçu
- Capture audio système ou audio de l'onglet lorsque le navigateur le permet
- Twitch, Kick et adresse RTMP personnalisée
- Résolution 480p, 720p ou 1080p
- 30 ou 60 FPS et débit vidéo réglable
- Transmission navigateur → serveur en WebSocket
- Encodage H.264/AAC côté serveur via FFmpeg
- Clé de stream masquée et jamais écrite dans les logs de l'application

## Installation

Installe Node.js 20 ou plus récent, puis ouvre un terminal dans le dossier :

```bash
npm install
npm start
```

Le site est ensuite disponible sur `http://localhost:9854`.

Pour l'utiliser depuis un autre appareil ou un vrai domaine, configure un
reverse proxy HTTPS avec le support des WebSockets. Le partage d'écran exige
HTTPS, sauf sur `localhost`.

## Obtenir une clé

- Twitch : Tableau de bord des créateurs > Paramètres > Stream
- Kick : Creator Dashboard > Settings > Stream

Ne montre jamais ta clé en vidéo et ne la partage avec personne. Si elle a été
affichée publiquement, réinitialise-la immédiatement depuis la plateforme.

## Limites de cette première version

La capture audio dépend du navigateur, du système et de la source choisie.
Cette version diffuse une seule source. Chaque live utilise un processus FFmpeg,
donc prévois suffisamment de CPU sur le serveur. Ne rends pas ce service public
sans ajouter une authentification et des limites par utilisateur.
