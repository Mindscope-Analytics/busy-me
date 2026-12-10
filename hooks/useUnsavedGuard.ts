import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { confirmAsync } from '@/lib/confirm';

export const UNSAVED_TITLE = 'Cambios sin guardar';
export const UNSAVED_MESSAGE = 'Si sales ahora se pierden los cambios.';
export const UNSAVED_OK = 'Salir sin guardar';

/** Pregunta antes de descartar cambios; true = se puede salir. */
export const confirmDiscard = () => confirmAsync(UNSAVED_TITLE, UNSAVED_MESSAGE, UNSAVED_OK);

/**
 * Mientras haya cambios sin guardar (P-020): confirma antes de que la pantalla salga de la pila
 * (botón atrás de Android, router.back(), atrás del navegador) y, en web, antes de cerrar o
 * recargar la pestaña. Devuelve una ref: ponla en true para salir sin preguntar (ya se confirmó
 * o ya se guardó).
 */
export function useUnsavedGuard(dirty: boolean) {
  const navigation = useNavigation();
  const allow = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (allow.current) return;
      e.preventDefault();
      void confirmDiscard().then((ok) => {
        if (!ok) return;
        allow.current = true;
        navigation.dispatch(e.data.action);
      });
    });
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    const onUnload = (ev: BeforeUnloadEvent) => {
      if (allow.current) return;
      ev.preventDefault();
      ev.returnValue = '';
    };
    if (web) window.addEventListener('beforeunload', onUnload);
    return () => {
      unsubscribe();
      if (web) window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty, navigation]);
  return allow;
}
