const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/
const LABEL_PATTERN = /^[a-z0-9-]+$/

export const normalizeChildSafetyDomain = (
  input: string,
): string | undefined => {
  let value = input.trim().toLowerCase()

  for (const scheme of ['https://', 'http://']) {
    if (value.startsWith(scheme)) {
      value = value.slice(scheme.length)
      break
    }
  }

  let host = value.split(/[/?#]/, 1)[0]?.replace(/^\.+|\.+$/g, '') ?? ''
  if (host.startsWith('www.')) {
    host = host.slice(4)
  }
  host = host.replace(/^\.+|\.+$/g, '')

  if (
    !host ||
    host.length > 253 ||
    host.includes(':') ||
    IPV4_PATTERN.test(host) ||
    host.split('.').length < 2
  ) {
    return undefined
  }

  const labels = host.split('.')
  if (
    labels.some(
      (label) =>
        !label ||
        label.length > 63 ||
        label.startsWith('-') ||
        label.endsWith('-') ||
        !LABEL_PATTERN.test(label),
    )
  ) {
    return undefined
  }

  return host
}
