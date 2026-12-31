// PREVIEW ONLY: turns an article (markdown) into safe HTML.
import { marked } from 'marked'
import DOMPurify from 'dompurify'

const SITE = 'https://www.islamtaiwan.com'

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}=(?:"([^"]*)"|\\{([^}]*)\\})`))?.slice(1).find(v => v !== undefined) ?? ''
const text = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

// Their articles are markdown with a few components of their own; turn those into plain HTML.
export function toHtml(source: string) {
  const markdown = source
    .replace(/\sstyle=\{\{[\s\S]*?\}\}/g, '')
    .replace(/^[ \t]+(?=<)/gm, '')
    .replace(/<iframe[\s\S]*?youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})[\s\S]*?<\/iframe>/g, '\n\n<p>video:$1</p>\n\n')
    .replace(/<Callout[^>]*>/g, '<blockquote>\n\n').replace(/<\/Callout>/g, '\n\n</blockquote>')
    .replace(/<Verse\b[\s\S]*?\/>/g, tag =>
      `<blockquote><p dir="rtl" lang="ar">${text(attr(tag, 'arabicText'))}</p><p>${text(attr(tag, 'translationText'))}</p><p><small>《古蘭經》${text(attr(tag, 'surah'))}:${text(attr(tag, 'verse'))}</small></p></blockquote>`)
    .replace(/<Quran\b[\s\S]*?\/>/g, tag => {
      const surah = attr(tag, 'surah').replace(/\D/g, '')
      return `<p><a href="${SITE}/quran/${surah}">《古蘭經》${surah}:${text(attr(tag, 'verses'))}</a></p>`
    })
    .replace(/<ImageWithCaption\b[\s\S]*?\/>/g, tag =>
      `<figure><img src="${text(attr(tag, 'src'))}" alt=""><figcaption>${text(attr(tag, 'caption'))}</figcaption></figure>`)

  // Outside data: sanitise everything, then add back only the YouTube players.
  const clean = DOMPurify.sanitize(marked.parse(markdown, { async: false }) as string, { FORBID_ATTR: ['style', 'class', 'id'], FORBID_TAGS: ['style', 'form', 'input', 'button'] })
  const page = new DOMParser().parseFromString(clean, 'text/html')
  page.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href')!
    if (href.startsWith('/')) a.setAttribute('href', SITE + href)
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener')
  })
  return page.body.innerHTML
    // Markdown misses bold that sits against Chinese punctuation.
    .replace(/\*\*([^*<>\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/<p>video:([\w-]{11})<\/p>/g, '<iframe src="https://www.youtube.com/embed/$1?playsinline=1&rel=0" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>')
}

