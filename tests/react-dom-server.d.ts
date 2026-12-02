// Tipos mínimos para tests/card-web.test.tsx: react-dom viene con Expo web pero sin @types/react-dom.
declare module 'react-dom/server' {
  import type { ReactElement } from 'react';
  export function renderToString(element: ReactElement): string;
}
