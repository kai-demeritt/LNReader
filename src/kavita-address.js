// Shared by Expo prebuild and the app. Only a DNS name may enter native XML.
function httpHost(value) {
  const host = value?.trim().toLowerCase() || '';
  if (host && (host.length > 253 || !host.split('.').every(
    (label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
  ))) {
    throw new Error('EXPO_PUBLIC_KAVITA_HTTP_HOST must be a single hostname without a scheme or port.');
  }
  return host;
}

function serverAddress(value, allowedHost, URLParser) {
  const trimmed = value.trim();
  const address = new URLParser(allowedHost && trimmed === allowedHost ? `http://${allowedHost}` : trimmed);
  const permitted = address.protocol === 'https:' ||
    (allowedHost && address.protocol === 'http:' && address.hostname === allowedHost);
  if (!permitted || address.username || address.password || address.search || address.hash) {
    throw new Error('Enter an HTTPS Kavita server address without credentials, query or fragment.');
  }
  return address.href.replace(/\/+$/, '');
}

module.exports = { httpHost, serverAddress };
