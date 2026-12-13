import { useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, type GestureResponderEvent, type PanResponderGestureState } from 'react-native';

export type SwipeDirection = -1 | 1;

export function useNavigationMotion(index: number, reduceMotion: boolean) {
  const previous = useRef(index);
  const opacity = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = index;
    if (reduceMotion || from === index) {
      opacity.setValue(1);
      translateX.setValue(0);
      return;
    }
    opacity.setValue(0.35);
    translateX.setValue(index > from ? 26 : -26);
    const options = { duration: 210, easing: Easing.out(Easing.cubic), useNativeDriver: true };
    const animation = Animated.parallel([
      Animated.timing(opacity, { ...options, toValue: 1 }),
      Animated.timing(translateX, { ...options, toValue: 0 }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [index, opacity, reduceMotion, translateX]);

  return { opacity, transform: [{ translateX }] };
}

export function useNavigationSwipe(
  onSwipe: (direction: SwipeDirection) => void,
  enabled = true,
  capture = true,
) {
  const action = useRef(onSwipe);
  useLayoutEffect(() => { action.current = onSwipe; }, [onSwipe]);

  return useMemo(() => {
    const responder = PanResponder.create({
      [capture ? 'onMoveShouldSetPanResponderCapture' : 'onMoveShouldSetPanResponder']: (
        _event: GestureResponderEvent, gesture: PanResponderGestureState,
      ) => {
        const distance = Math.abs(gesture.dx);
        return enabled && gesture.numberActiveTouches === 1 && distance >= 16 && distance > Math.abs(gesture.dy) * 1.5;
      },
      onPanResponderRelease: (_, gesture) => {
        const distance = Math.abs(gesture.dx);
        if (!enabled || distance < 58 || distance < Math.abs(gesture.dy) * 1.25) return;
        action.current(gesture.dx < 0 ? 1 : -1);
      },
    });
    return responder.panHandlers;
  }, [capture, enabled]);
}

// Native modals keep the responder at their host. Observe touches inside the
// modal without taking the responder away from its scroll views and controls.
export function useModalSwipe(axis: 'horizontal' | 'down', onSwipe: () => void, enabled = true) {
  const start = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  return {
    onTouchStart(event: GestureResponderEvent) {
      const { touches, pageX, pageY, identifier } = event.nativeEvent;
      start.current = enabled && touches.length === 1 ? { x: pageX, y: pageY, id: identifier } : undefined;
    },
    onTouchCancel() { start.current = undefined; },
    onTouchEnd(event: GestureResponderEvent) {
      const origin = start.current;
      start.current = undefined;
      const touch = event.nativeEvent.changedTouches.find(({ identifier }) => identifier === origin?.id);
      if (!enabled || !origin || !touch) return;
      const dx = touch.pageX - origin.x;
      const dy = touch.pageY - origin.y;
      const distance = axis === 'down' ? dy : Math.abs(dx);
      const cross = axis === 'down' ? dx : dy;
      if (distance >= 58 && distance >= Math.abs(cross) * 1.25) onSwipe();
    },
  };
}
