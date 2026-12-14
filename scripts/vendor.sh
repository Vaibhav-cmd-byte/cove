#!/usr/bin/env bash
# Copies the three.js files the game uses into www/vendor so it runs offline (APK) and on GitHub Pages.
set -euo pipefail
rm -rf www/vendor && mkdir -p www/vendor/jsm
cp node_modules/three/build/three.module.js www/vendor/
for d in postprocessing shaders utils loaders; do cp -r "node_modules/three/examples/jsm/$d" www/vendor/jsm/; done
echo "vendored three $(node -p "require('three/package.json').version")"
