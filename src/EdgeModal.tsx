import { Modal, type ModalProps, ScrollView, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function EdgeModal(props: ModalProps) {
  return <Modal statusBarTranslucent navigationBarTranslucent {...props} />;
}

export function ModalScrollView({ contentContainerStyle, ...props }: ScrollViewProps) {
  const { bottom } = useSafeAreaInsets();
  return <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false}
    keyboardShouldPersistTaps="handled" {...props}
    contentContainerStyle={[contentContainerStyle, { paddingBottom: 18 + bottom }]} />;
}
