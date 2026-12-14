import { useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, type GestureResponderEvent } from 'react-native';

const backSwipeEdgeWidth = 24;

export type ScreenTransition = 'fade' | 'slide' | 'scale' | 'none';

export function useNavigationFade(route: string | number, reduceMotion: boolean, style: ScreenTransition = 'fade') {
  const previous = useRef(route);
  const progress = useRef(new Animated.Value(1)).current;

  useLayoutEffect(() => {
    const changed = previous.current !== route;
    previous.current = route;
    if (reduceMotion || style === 'none' || !changed) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      duration: 210, easing: Easing.out(Easing.cubic), toValue: 1, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [route, progress, reduceMotion, style]);

  if (style === 'slide') {
    return {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
    };
  }
  if (style === 'scale') {
    return {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
      transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
    };
  }
  return { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) };
}

export function useNavigationBackSwipe(onBack: () => void, enabled = true) {
  const action = useRef(onBack);
  useLayoutEffect(() => { action.current = onBack; }, [onBack]);

  return useMemo(() => {
    let start: { x: number; y: number } | undefined;
    const responder = PanResponder.create({
      onStartShouldSetPanResponderCapture: ({ nativeEvent: { touches, pageX, pageY } }) => {
        start = enabled && touches.length === 1 && pageX <= backSwipeEdgeWidth
          ? { x: pageX, y: pageY }
          : undefined;
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, gesture) => {
        if (!start || gesture.numberActiveTouches !== 1) return false;
        const dx = gesture.moveX - start.x;
        return dx >= 16 && dx > Math.abs(gesture.moveY - start.y) * 1.5;
      },
      onPanResponderRelease: ({ nativeEvent: { pageX, pageY } }) => {
        if (start && isDismissalSwipe(pageX - start.x, pageY - start.y)) action.current();
        start = undefined;
      },
      onPanResponderTerminate: () => { start = undefined; },
    });
    return responder.panHandlers;
  }, [enabled]);
}

function isDismissalSwipe(distance: number, cross: number) {
  return distance >= 58 && distance >= Math.abs(cross) * 1.25;
}

// Native modals keep the responder at their host. Observe touches inside the
// modal without taking the responder away from its scroll views and controls.
export function useModalSwipe(direction: 'back' | 'down', onSwipe: () => void, enabled = true) {
  const start = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  return {
    onTouchStart(event: GestureResponderEvent) {
      const { touches, pageX, pageY, identifier } = event.nativeEvent;
      start.current = enabled && touches.length === 1 && (direction === 'down' || pageX <= backSwipeEdgeWidth)
        ? { x: pageX, y: pageY, id: identifier }
        : undefined;
    },
    onTouchCancel() { start.current = undefined; },
    onTouchEnd(event: GestureResponderEvent) {
      const origin = start.current;
      start.current = undefined;
      const touch = event.nativeEvent.changedTouches.find(({ identifier }) => identifier === origin?.id);
      if (!enabled || !origin || !touch) return;
      const dx = touch.pageX - origin.x;
      const dy = touch.pageY - origin.y;
      const distance = direction === 'down' ? dy : dx;
      const cross = direction === 'down' ? dx : dy;
      if (isDismissalSwipe(distance, cross)) onSwipe();
    },
  };
}
