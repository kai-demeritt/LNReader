import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { connectKavita, defaultKavitaServer, disconnectKavita } from './kavita';
import { ModalHeader } from './ModalHeader';
import { day, ePaper, night, usePalette } from './palette';
import { removeSourceRepository, saveSourceRepository } from './reader-state';
import { fetchRepository, type Repository } from './sources';
import { actionText, control, layout } from './ui';

export type Extension = { kind: 'kavita' } | { kind: 'repository'; repository?: Repository };

export function ExtensionSettings({ extension, server, reduceMotion, close, onKavitaConnected, onKavitaDisconnected,
  onRepositoryChanged }: {
  extension: Extension; server?: string; reduceMotion: boolean; close: () => void;
  onKavitaConnected: (server: string) => void; onKavitaDisconnected: () => void;
  onRepositoryChanged: (removedUrl?: string) => void;
}) {
  const colors = usePalette();
  const styles = colors === ePaper ? paperStyles : colors.night ? nightStyles : dayStyles;
  const { top, left, right } = useSafeAreaInsets();
  const isKavita = extension.kind === 'kavita';
  const repository = extension.kind === 'repository' ? extension.repository : undefined;
  const [draftAddress, setDraftAddress] = useState<string>();
  const address = draftAddress ?? (isKavita ? server ?? defaultKavitaServer : repository?.url ?? '');
  const [authKey, setAuthKey] = useState('');
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const working = useRef(false);
  const title = isKavita ? 'Kavita' : repository?.name ?? 'Add catalog repository';

  function goBack() {
    if (!working.current) close();
  }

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
    return <FeedbackPressable accessibilityRole="button" disabled={!!busy} onPress={action}
      style={[styles.button, primary && styles.primary, busy && styles.disabled]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </FeedbackPressable>;
  }

  return (
    <EdgeModal onRequestClose={goBack} animationType={reduceMotion ? 'none' : 'slide'}>
      <KeyboardAvoidingView style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ModalHeader title={title} close={goBack} disabled={!!busy} />
        <ModalScrollView contentContainerStyle={styles.content}>
          {isKavita && <>
            <Text style={styles.statusText}>{server ? 'Connected to ' + server : 'Connect to your Kavita library.'}</Text>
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
          </>}
          {!isKavita && <>
            <View style={styles.field}>
              <Text style={styles.label}>Repository address</Text>
              {repository ? <Text selectable style={styles.statusText}>{repository.url}</Text>
                : <TextInput accessibilityLabel="Repository URL" value={address} onChangeText={setDraftAddress}
                  style={styles.input} keyboardType="url" autoCapitalize="none" autoCorrect={false} editable={!busy}
                  placeholder="https://example.org/catalog.json" placeholderTextColor={colors.muted} />}
            </View>
            <View style={styles.actions}>
              {button(repository ? 'Refresh repository' : 'Add repository', () => void run('Loading repository…', async () => {
                saveSourceRepository(await fetchRepository(address));
                Keyboard.dismiss();
                onRepositoryChanged();
                if (repository) setNotice('Repository refreshed.');
                else close();
              }), true)}
              {repository && button('Remove repository', () => void run('Removing repository…', () => {
                removeSourceRepository(repository.url);
                onRepositoryChanged(repository.url);
                close();
              }))}
            </View>
          </>}
          {busy && <View style={styles.progress} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accent} />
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
