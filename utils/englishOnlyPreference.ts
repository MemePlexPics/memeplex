const ALL_MEMES_COUNTRIES: Readonly<Record<string, true | undefined>> = {
  RU: true,
  UA: true,
  BY: true,
}
const ALL_MEMES_LANGUAGES: Readonly<Record<string, true | undefined>> = {
  ru: true,
  uk: true,
  be: true,
}

export const shouldDefaultToEnglishOnly = (
  country: string | undefined,
  languages: readonly string[] = [],
) => {
  if (country && ALL_MEMES_COUNTRIES[country.toUpperCase()] === true) return false
  return !languages.some(language => {
    try {
      const locale = new Intl.Locale(language.replace(/_/g, '-'))
      return (
        ALL_MEMES_LANGUAGES[locale.language] === true ||
        (locale.region !== undefined && ALL_MEMES_COUNTRIES[locale.region] === true)
      )
    } catch {
      return false
    }
  })
}
