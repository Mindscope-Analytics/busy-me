import { Platform, Text, type TextProps } from 'react-native';

/**
 * Texto de una línea con elipsis y, en web, el texto completo como tooltip nativo (`title`) al
 * pasar el mouse (P-017, tabla de Pendientes). react-native-web no reenvía `title`, así que se
 * fija en el nodo DOM por ref; en nativo no hay tooltip y el texto queda truncado igual.
 */
export function Truncate({ children, ...props }: TextProps & { children: string }) {
  return (
    <Text
      {...props}
      numberOfLines={1}
      ref={(node) => {
        if (Platform.OS !== 'web' || !node) return;
        const el = node as unknown as { setAttribute?: (k: string, v: string) => void };
        el.setAttribute?.('title', children);
      }}
    >
      {children}
    </Text>
  );
}
