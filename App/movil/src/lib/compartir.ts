import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/** iPhone o iPad (el iPad se presenta como un Mac con pantalla tactil). */
const esIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Entrega un PDF: en Android y en el iPhone abre la hoja de compartir (guardar en Archivos, imprimir, enviar...); en
 * el resto de navegadores lo descarga. En la web hay que llamarla directamente al pulsar, sin esperas antes: Safari
 * solo deja compartir como respuesta inmediata a un toque.
 */
export async function entregarPdf(bytes: Uint8Array, nombre: string, titulo: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    if (esIos() && typeof navigator.canShare === 'function') {
      const files = [new window.File([blob], nombre, { type: 'application/pdf' })];
      if (navigator.canShare({ files })) {
        try { await navigator.share({ files }); } catch (e: any) { if (e?.name !== 'AbortError') throw e; /* cerrada sin elegir */ }
        return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return;
  }
  const f = new File(Paths.cache, nombre);
  await f.write(bytes);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este dispositivo no permite compartir archivos.');
  await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', dialogTitle: titulo });
}
