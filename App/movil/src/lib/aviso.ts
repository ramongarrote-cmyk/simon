import { Alert as AlertNativo, Platform, type AlertButton } from 'react-native';

/**
 * Igual que Alert de React Native, pero tambien funciona en la web (alli Alert.alert no muestra nada):
 * un mensaje se muestra con window.alert y una pregunta con botones con window.confirm (Aceptar = el boton
 * que no es "cancel"; Cancelar = el de cancelar).
 */
export const Alert = {
  alert(titulo: string, mensaje?: string, botones?: AlertButton[]) {
    if (Platform.OS !== 'web') return AlertNativo.alert(titulo, mensaje, botones);
    const texto = mensaje ? `${titulo}\n\n${mensaje}` : titulo;
    const accion = botones?.find((b) => b.style !== 'cancel');
    if (!botones?.length || !accion || botones.length === 1) {
      window.alert(texto);
      botones?.[0]?.onPress?.();
      return;
    }
    if (window.confirm(`${texto}\n\n(Aceptar = ${accion.text ?? 'Sí'})`)) accion.onPress?.();
    else botones.find((b) => b.style === 'cancel')?.onPress?.();
  },
};
