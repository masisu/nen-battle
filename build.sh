#!/bin/sh
# src/ から単一HTMLを組み立てる
cd "$(dirname "$0")"
{ cat src/head.html; echo '<script id="engine">'; cat src/engine.js; echo '</script>'; cat src/app.js; } > index.html
