# E2E con Playwright

Pruebas de punta a punta sobre el build web de Expo.

```
npm run e2e:install   # una vez, descarga Chromium
npm run e2e           # exporta el build web a dist-web/ y corre las pruebas
npm run e2e:report    # abre el reporte HTML de la última corrida
```

- `E2E_SKIP_BUILD=1 npm run e2e` reutiliza el `dist-web/` existente.
- Los datos se siembran en `localStorage` antes de cargar la app (ver `fixtures.ts`), así cada prueba arranca con un estado conocido.
- Los selectores usan roles y etiquetas de accesibilidad en español, así que si cambia un texto de `src/i18n/es.ts` puede que haya que ajustar la prueba.
- En GitHub corre con el workflow `E2E` (manual o al subir a esta rama).
- `__tests__/appFlows.test.tsx` recorre los mismos flujos con Jest sobre la app completa y su navegación real, así un texto o un flujo roto se detecta con `npm test` aunque no haya navegador.
