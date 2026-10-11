import { getPublicationCaption, PhotoCaptionGroups } from '../services/utils/photoCaptions'
import type { HistoryMessage } from '../services/utils/photoCaptions'
import { getNewDoc } from '../services/ocr/utils/getNewDoc'

const photo = (id: number, caption?: string, group?: string): HistoryMessage => ({
  id,
  date: 100,
  message: caption,
  grouped_id: group,
  media: { photo: { id } },
})

it('publishes the reviewed caption even when a reused photo has an older or missing stored caption', () => {
  expect(getPublicationCaption(true, null, 'Reviewed caption\nSecond line')).toBe(
    'Reviewed caption\nSecond line',
  )
  expect(getPublicationCaption(true, 'Old caption', 'Updated caption')).toBe('Updated caption')
  expect(getPublicationCaption(true, 'Stored caption')).toBe('Stored caption')
  expect(getPublicationCaption(true, null)).toBeUndefined()
  expect(getPublicationCaption(true, 'Old caption', null)).toBeUndefined()
  expect(getPublicationCaption(false, 'Stored caption', 'Reviewed caption')).toBeUndefined()
})

it('scrapes each photo in a newest-first album with its caption', () => {
  const groups = new PhotoCaptionGroups(true)
  expect(groups.push(photo(3, undefined, 'album'))).toEqual([])
  expect(groups.push(photo(2, undefined, 'album'))).toEqual([])
  expect(groups.push(photo(1, 'Caption\nwith lines', 'album'))).toEqual([])
  const rows = groups.flush()
  expect(rows.map(row => row.message.id)).toEqual([3, 2, 1])
  expect(rows.map(row => row.sourceText)).toEqual(Array(3).fill('Caption\nwith lines'))
})

it('keeps pending album photos until a caption on the next history page is received', () => {
  const groups = new PhotoCaptionGroups(true)
  groups.push(photo(4, undefined, 'first'))
  groups.push(photo(3, 'First album caption', 'first'))
  const rows = groups.push(photo(2, 'Second album caption', 'second'))
  expect(rows.map(row => row.sourceText)).toEqual(['First album caption', 'First album caption'])
  expect(groups.flush().map(row => row.sourceText)).toEqual(['Second album caption'])
})

it('does not leak an album caption to another album or a standalone picture', () => {
  const groups = new PhotoCaptionGroups(true)
  groups.push(photo(3, 'Album caption', 'album'))
  const rows = groups.push(photo(2))
  expect(rows.map(row => row.sourceText)).toEqual(['Album caption', undefined])
  groups.push(photo(1, undefined, 'another'))
  expect(groups.flush()[0].sourceText).toBeUndefined()
  expect(groups.flush()).toEqual([])
})

it('can use a caption at the cutoff without emitting that older photo', () => {
  const groups = new PhotoCaptionGroups(true)
  groups.push(photo(2, undefined, 'album'))
  expect(groups.hasPendingPhotos).toBe(true)
  groups.push(photo(3, undefined, 'album'), false)
  expect(groups.hasPendingPhotos).toBe(true)
  groups.push(photo(1, 'Caption at cutoff', 'album'), false)
  expect(groups.flush().map(row => [row.message.id, row.sourceText])).toEqual([
    [2, 'Caption at cutoff'],
  ])
  expect(groups.hasPendingPhotos).toBe(false)
})

it('preserves individual captions, including a caption carried by a non-photo album member', () => {
  const groups = new PhotoCaptionGroups(true)
  groups.push(photo(3, 'Individual caption', 'album'))
  groups.push(photo(2, undefined, 'album'))
  groups.push({ id: 1, date: 100, grouped_id: 'album', message: 'Video caption' })
  expect(groups.flush().map(row => row.sourceText)).toEqual([
    'Individual caption',
    'Individual caption',
  ])
  groups.push(photo(5, undefined, 'next'))
  groups.push({ id: 4, date: 100, grouped_id: 'next', message: 'Video caption' })
  expect(groups.flush()[0].sourceText).toBe('Video caption')
})

it('does not pass captions or delay photos when with-text is disabled', () => {
  const groups = new PhotoCaptionGroups(false)
  expect(groups.push(photo(2, 'Caption', 'album'))).toEqual([
    { message: photo(2, 'Caption', 'album') },
  ])
  expect(groups.push(photo(1, undefined, 'album'))[0].sourceText).toBeUndefined()
  expect(groups.push(photo(0), false)).toEqual([])
  expect(groups.flush()).toEqual([])
})

it('preserves the entire caption and OCR text in the search index', () => {
  const caption = 'Caption '.repeat(300)
  const payload = {
    channelName: 'channel',
    messageId: 1,
    photoId: 2,
    date: 100,
    fileName: 'photo.jpg',
    sourceText: caption,
  }
  expect(getNewDoc(payload, { eng: 'Recognized text' }).eng).toBe(caption + '\nRecognized text')
  expect(getNewDoc(payload, { eng: '' }).eng).toBe(caption)
  expect(getNewDoc({ ...payload, sourceText: undefined }, { eng: 'Recognized text' }).eng).toBe(
    'Recognized text',
  )
})
