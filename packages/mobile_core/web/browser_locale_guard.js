// Flutter web expects browser locales in BCP 47 form. Linux Chromium can emit
// nonstandard POSIX variants such as en-US@posix or es_ES@euro.
// Normalize only malformed values before Flutter's asynchronous bootstrap.
(() => {
  const input = navigator.languages?.length ? [...navigator.languages] : [navigator.language];
  const canonical = (raw) => {
    const candidate = typeof raw === 'string'
      ? raw.split('@', 1)[0].split('.', 1)[0].replace(/_/g, '-')
      : '';
    try {
      return Intl.getCanonicalLocales(candidate)[0] || 'en-US';
    } catch {
      return 'en-US';
    }
  };
  const language = canonical(navigator.language);
  const languages = input.map(canonical);
  if (language === navigator.language && languages.every((value, i) => value === input[i])) {
    return;
  }
  // Instance properties take precedence over browser prototype accessors;
  // valid language settings are never overridden.
  Object.defineProperty(navigator, 'language', { configurable: true, get: () => language });
  Object.defineProperty(navigator, 'languages', { configurable: true, get: () => languages });
})();
