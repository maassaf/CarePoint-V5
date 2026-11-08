type MasterDataLabelLocale = "en" | "ar" | "fr" | "es";

export function missingMasterDataLabelLocales(
  labels: Partial<Record<MasterDataLabelLocale, string | null | undefined>> | null | undefined,
): MasterDataLabelLocale[];
