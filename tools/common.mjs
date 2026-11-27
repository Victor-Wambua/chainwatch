import { chromium } from 'playwright';
export const EXE='/Users/<you>/Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
export const BASE='http://localhost:4480/prototype/';
export const launch=()=>chromium.launch({executablePath:EXE});
