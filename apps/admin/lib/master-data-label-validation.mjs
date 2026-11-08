const REQUIRED_LABEL_LOCALES = ["en", "ar", "fr", "es"];

export function missingMasterDataLabelLocales(labels) {
  return REQUIRED_LABEL_LOCALES.filter((locale) => {
    const value = labels?.[locale];
    return typeof value !== "string" || value.trim().length === 0;
  });
}
