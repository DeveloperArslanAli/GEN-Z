@echo off
cd /d "%~dp0"
npm.cmd run build && npm.cmd test && npx.cmd jest --config ./test/jest-e2e-suite.json && npx.cmd playwright test --config=test/playwright.config.ts
