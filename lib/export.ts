import { Platform } from 'react-native';

/**
 * Descarga de un archivo de texto (CSV del reporte, P-017). Web: enlace con Blob (en Chrome
 * Android también descarga; si el navegador ofrece compartir archivos, se usa primero para que
 * el CSV salga por WhatsApp/correo). Nativo: pendiente de expo-sharing (Fase 1b).
 */
export async function saveTextFile(name: string, text: string, mime = 'text/csv;charset=utf-8'): Promise<'downloaded' | 'shared' | 'unsupported'> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return 'unsupported';
  const blob = new Blob([text], { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (typeof File !== 'undefined' && nav.canShare && nav.share) {
    const file = new File([blob], name, { type: mime });
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: name });
        return 'shared';
      } catch {
        // Cancelado o no permitido: cae a la descarga.
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
