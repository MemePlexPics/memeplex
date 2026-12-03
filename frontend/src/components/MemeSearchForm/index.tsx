import stylex from '@stylexjs/stylex'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { s } from './style'

import { Button, Input } from '@/components/atoms'

export const MemeSearchForm = (props: {
  query: string
  onUpdate: (query: string) => void
  englishOnly: boolean
  onEnglishOnlyChange: (englishOnly: boolean) => void
}) => {
  const { t } = useTranslation()
  const [query, setQuery] = useState(props.query)
  const englishOnlyId = useId()

  const onClickSearch = () => {
    props.onUpdate(query)
  }

  const onChangeQuery = (event: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value)
  }

  return (
    <div {...stylex.props(s.container)}>
      <div {...stylex.props(s.inputRow)}>
        <Input
          className='input'
          type='text'
          placeholder={t('placeholder.memeSearch')}
          value={query}
          onChange={onChangeQuery}
          onPressEnter={onClickSearch}
        />
        <Button
          value={t('button.search')}
          onClick={onClickSearch}
        />
      </div>
      <label {...stylex.props(s.englishOnly)}>
        <input
          type='checkbox'
          checked={props.englishOnly}
          onChange={event => props.onEnglishOnlyChange(event.target.checked)}
          aria-describedby={`${englishOnlyId}-help`}
        />
        {t('label.englishOnly')}
      </label>
      <small id={`${englishOnlyId}-help`}>{t('label.englishOnlyHelp')}</small>
    </div>
  )
}
