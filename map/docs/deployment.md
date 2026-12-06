# GitHub Pages deployment

This project is a static site. Publish the CONTENTS of this folder at the root of the Racing repository.
Do not place the whole Ferrari_Porsche_Driving_Simulator folder inside another directory.

The repository root should directly contain:
  index.html
  .nojekyll
  cars/
  map/
  ui/
  engine/
  docs/

GitHub repository settings:
  Settings > Pages > Build and deployment
  Source: Deploy from a branch
  Branch: main
  Folder: /(root)

After pushing the files, wait for the pages-build-deployment workflow to finish successfully.
Then test this file directly in the browser:
  https://anshu-bhalani.github.io/Racing/engine/game-engine.js

If that direct URL shows JavaScript source, the engine file is being served. If it shows a 404 page,
check the Pages publishing source and make sure engine/game-engine.js is at the repository root path.
If it shows JavaScript but the simulator still fails, inspect the browser Network/Console panel for a
failed dependency request (for example, the Three.js CDN or the multiplayer module CDN).
