import { useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, type GestureResponderEvent, type PanResponderGestureState } from 'react-native';

export type SwipeDirection = -1 | 1;

export function useNavigationFade(route: string | number, reduceMotion: boolean) {
  const previous = useRef(route);
  const opacity = useRef(new Animated.Value(1)).current;

  useLayoutEffect(() => {
    const changed = previous.current !== route;
    previous.current = route;
    if (reduceMotion || !changed) {
      opacity.setValue(1);
      return;
    }
    opacity.setValue(0.35);
    const animation = Animated.timing(opacity, {
      duration: 210, easing: Easing.out(Easing.cubic), toValue: 1, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [route, opacity, reduceMotion]);

  return { opacity };
}

export function useNavigationSwipe(
  onSwipe: (direction: SwipeDirection) => void,
  enabled = true,
) {
  const action = useRef(onSwipe);
  useLayoutEffect(() => { action.current = onSwipe; }, [onSwipe]);

  return useMemo(() => {
    const responder = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (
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
  }, [enabled]);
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
