import { Pressable, type PressableProps } from 'react-native';

export function FeedbackPressable({ style, ...props }: PressableProps) {
  return <Pressable {...props} style={(state) => [
    typeof style === 'function' ? style(state) : style,
    state.pressed && { opacity: 0.62 },
  ]} />;
}
