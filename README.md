# Tinnitus-Lab

## Project description

Browser audio experiment for exploring tinnitus-related sound and visual feedback.

## Architecture

`src/main.js` boots the app; `src/dsp/AudioEngine.js` produces audio; `src/ui/Visualizer.js` renders feedback; static assets live in `public/`.

## Technology

JavaScript • Web Audio API • Vite

## Run locally

`npm install && npm run dev`

## Repository guide

The implementation is organized so that entry points remain thin and domain-specific logic stays in the modules named above. Configuration, assets, and deployment files are kept separate from application code. Review the source tree before changing behavior, and keep secrets in local environment files rather than committing them.
