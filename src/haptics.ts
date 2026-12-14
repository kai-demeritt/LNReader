import * as Haptics from 'expo-haptics';

export function hapticImpact(strength: 'light' | 'medium' = 'light') {
  try {
    const style = strength === 'medium'
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Light;
    void Haptics.impactAsync(style);
  } catch {
    // Ignore on platforms or simulators without haptic hardware.
  }
}

export function hapticSelection() {
  try {
    void Haptics.selectionAsync();
  } catch {
    // Ignore on platforms or simulators without haptic hardware.
  }
}

export function hapticSuccess() {
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Ignore on platforms or simulators without haptic hardware.
  }
}
