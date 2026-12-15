import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { connectKavita, defaultKavitaServer, disconnectKavita } from './kavita';
import { ModalHeader } from './ModalHeader';
import { useModalSwipe } from './navigation-motion';
import { day, ePaper, night, usePalette } from './palette';
import { actionText, control, layout } from './ui';

export type Extension = { kind: 'kavita' };

export function ExtensionSettings({ server, reduceMotion, close, onKavitaConnected, onKavitaDisconnected }: {
  extension: Extension;
  server?: string;
  reduceMotion: boolean;
  close: () => void;
  onKavitaConnected: (server: string) => void;
  onKavitaDisconnected: () => void;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const [draftAddress, setDraftAddress] = useState<string>();
  const address = draftAddress ?? (server ?? defaultKavitaServer);
  const [authKey, setAuthKey] = useState('');
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const working = useRef(false);

  function goBack() {
    if (!working.current) close();
  }

  const swipe = useModalSwipe('back', goBack, !busy);

  async function run(label: string, work: () => void | Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(label);
    setError(undefined);
    setNotice(undefined);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'The source could not be reached.');
    } finally {
      working.current = false;
      setBusy(undefined);
    }
  }

  function button(label: string, action: () => void, primary = false) {
    return (
      <FeedbackPressable accessibilityRole="button" disabled={!!busy} onPress={action}
        style={[styles.button, primary && styles.primary, busy && styles.disabled]}>
        <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
      </FeedbackPressable>
    );
  }

  return (
    <EdgeModal onRequestClose={goBack} animationType={reduceMotion ? 'none' : 'fade'}>
      <KeyboardAvoidingView {...swipe} style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ModalHeader title="Kavita" close={goBack} disabled={!!busy} />
        <ModalScrollView contentContainerStyle={styles.content}>
          <Text style={styles.statusText}>{server ? 'Connected to ' + server : 'Connect to your Kavita library.'}</Text>
          <Text style={styles.statusText}>Only connect a server you trust. It receives your Auth Key, searches and book requests. Disconnect to remove the saved key.</Text>
          <View style={styles.field}>
            <Text style={styles.label}>Server address</Text>
            <TextInput accessibilityLabel="Kavita server address" value={address} onChangeText={setDraftAddress}
              style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false} editable={!busy}
              autoComplete="off" textContentType="none"
              placeholder="https://kavita.example.org" placeholderTextColor={colors.muted} />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Auth Key</Text>
            <TextInput accessibilityLabel="Kavita Auth Key" value={authKey} onChangeText={setAuthKey}
              style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy}
              autoComplete="off" textContentType="none" importantForAutofill="no"
              placeholder={server ? 'Enter an Auth Key to update' : 'Enter an Auth Key'} placeholderTextColor={colors.muted} />
          </View>
          <View style={styles.actions}>
            {button(server ? 'Update connection' : 'Connect Kavita', () => void run('Connecting to Kavita…', async () => {
              const connected = await connectKavita(address, authKey);
              Keyboard.dismiss();
              setAuthKey('');
              onKavitaConnected(connected);
            }), true)}
            {server && button('Disconnect Kavita', () => void run('Disconnecting Kavita…', async () => {
              await disconnectKavita();
              Keyboard.dismiss();
              setDraftAddress(address);
              setAuthKey('');
              onKavitaDisconnected();
              setNotice('Disconnected.');
            }))}
          </View>
          {busy && <View style={styles.progress} accessibilityLiveRegion="polite">
            {!reduceMotion && <ActivityIndicator color={colors.accent} />}
            <Text style={styles.statusText}>{busy}</Text>
          </View>}
          {notice && <Text accessibilityLiveRegion="polite" style={styles.statusText}>{notice}</Text>}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        </ModalScrollView>
      </KeyboardAvoidingView>
    </EdgeModal>
  );
}

const makeStyles = (colors: typeof day) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', alignSelf: 'center', maxWidth: layout.contentWidth, padding: layout.gutter, gap: 16 },
  field: { gap: 6 },
  label: { ...actionText, color: colors.ink },
  statusText: { color: colors.muted, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  error: { color: colors.error, fontSize: 14 },
  input: { ...control, color: colors.ink, backgroundColor: colors.surface, borderColor: colors.border,
    borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { ...control, backgroundColor: colors.surface, paddingHorizontal: 14 },
  primary: { backgroundColor: colors.accent },
  buttonText: { ...actionText, color: colors.accent },
  primaryText: { color: colors.selectedText },
  disabled: { opacity: 0.65 },
});

const dayStyles = makeStyles(day);
const nightStyles = makeStyles(night);
const paperStyles = makeStyles(ePaper);
