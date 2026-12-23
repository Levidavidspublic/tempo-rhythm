import { useState } from 'react';
import { Pressable, type PressableProps } from 'react-native';

/**
 * Pressable whose style may depend on `pressed`.
 * NativeWind 4 drops a function passed to Pressable's `style` on native, which
 * left buttons without a background or border. Resolve it here first.
 */
export function Press({
  style,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      {...rest}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={
        typeof style === 'function' ? style({ pressed, hovered: false }) : style
      }
    />
  );
}
