import { useAtom } from 'jotai'

import { languageAtom } from '../../../store/atoms'
import { languageSchema } from '../../../store/preferenceSchemas'
import { Select } from '../../atoms'

export const LanguageSelector = (props: {
  languageOpetions: Record<string, string>
  className?: string
}) => {
  const [language, setLanguage] = useAtom(languageAtom)

  const onSelect = (value: string) => {
    setLanguage(languageSchema.parse(value))
  }

  return (
    <div className={props.className}>
      <Select
        options={props.languageOpetions}
        defaultValue={language}
        placeholder='Choose language'
        onSelect={onSelect}
      />
    </div>
  )
}
