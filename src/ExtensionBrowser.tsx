import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { URL } from 'react-native-url-polyfill';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { browserCopy, matchesPage, maxPageSize } from './browser-page';
import { EdgeModal, ModalScrollView } from './EdgeModal';
import { FeedbackPressable } from './FeedbackPressable';
import { ModalHeader } from './ModalHeader';
import { usePalette } from './palette';
import { actionText, control, layout } from './ui';

type Props = { url: string; publisher: string; name: string; finish: (html?: string) => void };

// This script is static. Never interpolate a source's selector, code, or URL into it.
const capture = `(function () {
  const page = document.body.cloneNode(true);
  page.querySelectorAll('script,style,noscript,template,iframe,object,embed,svg,form,input,textarea,select,button,[hidden],[contenteditable]').forEach(el => el.remove());
  const html = page.innerHTML;
  window.ReactNativeWebView.postMessage(JSON.stringify({
    href: location.href, html: html.length <= ${maxPageSize} ? html : null
  }));
})(); true;`;

export function ExtensionBrowser({ url, publisher, name, finish }: Props) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const view = useRef<WebView<unknown>>(null);
  const waiting = useRef(false);
  const [stage, setStage] = useState<'permission' | 'page' | 'review'>('permission');
  const [copy, setCopy] = useState<ReturnType<typeof browserCopy>>();
  const [markup, setMarkup] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  function cancel() { finish(); }
  function fail(message: string) {
    waiting.current = false;
    setReading(false);
    setError(message);
  }
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => fail('This page did not respond. It may block review. Retry or cancel.'), 5000);
    return () => clearTimeout(timer);
  }, [reading]);

  function receive({ nativeEvent }: WebViewMessageEvent) {
    if (!waiting.current || stage !== 'page') return;
    waiting.current = false;
    setReading(false);
    try {
      if (!matchesPage(nativeEvent.url, url) || nativeEvent.data.length > maxPageSize * 3) return cancel();
      const data = JSON.parse(nativeEvent.data);
      if (!matchesPage(data.href, url)) return cancel();
      if (typeof data.html !== 'string') return fail('The page is too large to share.');
      setCopy(browserCopy(data.html, url));
      setStage('review');
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : 'This page did not respond. It may block review. Retry or cancel.');
    }
  }

  function action(label: string, press: () => void, disabled = false) {
    return <FeedbackPressable accessibilityRole="button" onPress={press} disabled={disabled}
      style={[control, { backgroundColor: colors.accent, opacity: disabled ? 0.45 : 1 }]}>
      <Text style={[actionText, { color: colors.selectedText }]}>{label}</Text>
    </FeedbackPressable>;
  }

  return <EdgeModal presentationStyle="overFullScreen" onRequestClose={cancel} animationType="fade">
    <View accessibilityViewIsModal style={[styles.page, { backgroundColor: colors.paper, paddingTop: insets.top,
      paddingLeft: insets.left, paddingRight: insets.right }]}>
      <ModalHeader title={stage === 'review' ? 'Review page' : 'Source browser'} sheet cancel close={cancel} />
      <Text style={[styles.origin, { color: colors.ink }]}>{new URL(url).origin}</Text>
      {stage === 'page' ? <>
        <WebView ref={view} source={{ uri: url }} incognito cacheEnabled={false} domStorageEnabled={false}
          sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} allowFileAccess={false}
          allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
          geolocationEnabled={false} mediaCapturePermissionGrantType="deny" allowsLinkPreview={false}
          mixedContentMode="never" javaScriptCanOpenWindowsAutomatically={false} onOpenWindow={() => {}}
          originWhitelist={['*']} onShouldStartLoadWithRequest={request => matchesPage(request.url, url)}
          onLoadStart={() => { waiting.current = false; setReady(false); setReading(false); setError(''); }}
          onLoad={({ nativeEvent }) => matchesPage(nativeEvent.url, url) ? setReady(true) : cancel()}
          onMessage={receive} onContentProcessDidTerminate={cancel} onRenderProcessGone={cancel}
          onError={() => fail('Could not open this page.')} />
        <View style={[styles.bar, { paddingBottom: Math.max(layout.gutter, insets.bottom) }]}>
          {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>
            : !ready || reading ? <ActivityIndicator color={colors.accent} />
              : <Text style={{ color: colors.muted }}>Finish any site check yourself. Do not enter private information.</Text>}
          {action('Review page', () => {
            waiting.current = true;
            setReading(true);
            setError('');
            view.current?.injectJavaScript(capture);
          }, !ready || reading)}
        </View>
      </> : <ModalScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.ink }]}>{name}</Text>
        <Text style={{ color: colors.muted }}>Extension from {publisher}</Text>
        {copy ? <>
          <Text style={[styles.body, { color: colors.ink }]}>Share this text and its filtered markup with the extension? It can send this information to its approved sites. Cancel if the page contains private information.</Text>
          {action(markup ? 'Show text' : 'Show filtered HTML', () => setMarkup(!markup))}
          <Text selectable style={[styles.preview, { backgroundColor: colors.surface, color: colors.ink }]}>{markup ? copy.html : copy.text}</Text>
          {action('Share with extension', () => finish(copy.html))}
        </> : <>
          <Text style={[styles.body, { color: colors.ink }]}>This extension needs a page rendered in a browser. Opening it contacts the site and can load third-party resources. Only open public pages you trust.</Text>
          <Text selectable style={[styles.preview, { backgroundColor: colors.surface, color: colors.ink }]}>{url}</Text>
          <Text style={[styles.body, { color: colors.muted }]}>Do not sign in or enter personal details. You can review the page before sharing anything with the extension.</Text>
          {action('Open page', () => setStage('page'))}
        </>}
      </ModalScrollView>}
    </View>
  </EdgeModal>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  origin: { fontWeight: '600', paddingHorizontal: layout.gutter, paddingBottom: 12 },
  title: { fontSize: 20, fontWeight: '600' },
  bar: { padding: layout.gutter, gap: 10 },
  content: { width: '100%', maxWidth: layout.contentWidth, alignSelf: 'center', padding: layout.gutter, gap: 16 },
  body: { fontSize: 16, lineHeight: 23 },
  preview: { fontSize: 15, lineHeight: 22, padding: layout.gutter, borderRadius: 12 },
});
