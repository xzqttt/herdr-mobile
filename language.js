let language = navigator.language.startsWith('zh') ? 'zh' : 'en'
try {
  const saved = localStorage.getItem('herdr-lang')
  if (['zh', 'en'].includes(saved)) language = saved
} catch {}
document.documentElement.lang = language
const localize = (en, zh) => language === 'zh' ? zh : en
document.addEventListener('DOMContentLoaded', () => {
  const title = document.title
  function apply() {
    document.documentElement.lang = language
    document.title = localize(title, document.querySelector('h1 [lang="zh"]')?.innerText.replace('\n', '') + ' · Herdr Mobile')
    document.dispatchEvent(new Event('locale'))
  }
  document.querySelector('#language').onclick = () => {
    language = localize('zh', 'en')
    try { localStorage.setItem('herdr-lang', language) } catch {}
    apply()
  }
  apply()
})
