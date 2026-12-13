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
  axis: 'horizontal' | 'down',
  onSwipe: (direction: SwipeDirection) => void,
  enabled = true,
  capture = true,
) {
  const action = useRef(onSwipe);
  useLayoutEffect(() => { action.current = onSwipe; }, [onSwipe]);

  return useMemo(() => {
    function motion({ dx, dy }: { dx: number; dy: number }) {
      return axis === 'down' ? { distance: dy, cross: dx } : { distance: Math.abs(dx), cross: dy };
    }
    const responder = PanResponder.create({
      [capture ? 'onMoveShouldSetPanResponderCapture' : 'onMoveShouldSetPanResponder']: (
        _event: GestureResponderEvent, gesture: PanResponderGestureState,
      ) => {
        const { distance, cross } = motion(gesture);
        return enabled && gesture.numberActiveTouches === 1 && distance >= 16 && distance > Math.abs(cross) * 1.5;
      },
      onPanResponderRelease: (_, gesture) => {
        const { distance, cross } = motion(gesture);
        if (!enabled || distance < 58 || distance < Math.abs(cross) * 1.25) return;
        action.current(axis === 'down' || gesture.dx < 0 ? 1 : -1);
      },
    });
    return responder.panHandlers;
  }, [axis, capture, enabled]);
}
