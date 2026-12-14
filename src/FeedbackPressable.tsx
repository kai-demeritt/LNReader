import { useRef } from 'react';
import { Animated, Pressable, type GestureResponderEvent, type PressableProps } from 'react-native';

import { hapticImpact } from './haptics';

export function FeedbackPressable({ style, onLongPress, onPressIn, onPressOut, ...props }: PressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const hasLongPress = typeof onLongPress === 'function';

  function animateTo(value: number) {
    if (!hasLongPress) return;
    Animated.spring(scale, {
      toValue: value,
      useNativeDriver: true,
      speed: 32,
      bounciness: 6,
    }).start();
  }

  function handlePressIn(event: GestureResponderEvent) {
    if (hasLongPress) animateTo(0.975);
    onPressIn?.(event);
  }

  function handlePressOut(event: GestureResponderEvent) {
    if (hasLongPress) animateTo(1);
    onPressOut?.(event);
  }

  function handleLongPress(event: GestureResponderEvent) {
    hapticImpact('medium');
    animateTo(1.04);
    onLongPress?.(event);
  }

  const pressable = (
    <Pressable
      {...props}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onLongPress={hasLongPress ? handleLongPress : undefined}
      style={(state) => [
        typeof style === 'function' ? style(state) : style,
        state.pressed && { opacity: 0.68 },
      ]}
    />
  );

  if (!hasLongPress) return pressable;
  return <Animated.View style={{ transform: [{ scale }] }}>{pressable}</Animated.View>;
}
