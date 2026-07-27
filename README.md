# CraftpickStream

CraftpickStream est une application Electron de capture d'écran et de diffusion
vers Twitch, Kick ou un serveur RTMP/RTMPS personnalisé.

## Fonctions incluses

- Capture d'un écran ou d'une fenêtre avec aperçu
- Capture audio système lorsque Windows et la source le permettent
- Twitch, Kick et adresse RTMP personnalisée
- Résolution 480p, 720p ou 1080p
- 30 ou 60 FPS et débit vidéo réglable
- Encodage H.264/AAC via FFmpeg
- Clé de stream masquée et jamais écrite dans les logs de l'application

## Lancer le projet

Installe Node.js 20 ou plus récent, puis ouvre un terminal dans le dossier :

```bash
npm install
npm start
```

## Créer l'installateur Windows

```bash
npm run build:win
```

Le fichier d'installation sera généré dans le dossier `dist`.

## Obtenir une clé

- Twitch : Tableau de bord des créateurs > Paramètres > Stream
- Kick : Creator Dashboard > Settings > Stream

Ne montre jamais ta clé en vidéo et ne la partage avec personne. Si elle a été
affichée publiquement, réinitialise-la immédiatement depuis la plateforme.

## Limites de cette première version

La capture audio système dépend de Windows, du pilote audio et de la source
choisie. Cette version diffuse une source unique. Un mixeur micro, des scènes,
une webcam, des overlays et l'enregistrement local pourront être ajoutés dans
une prochaine version.
