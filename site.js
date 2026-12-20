const $ = selector => document.querySelector(selector)
const menu = $('#menu')
function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open))
  $('#links').classList.toggle('open', open)
}
menu.onclick = () => setMenu(menu.getAttribute('aria-expanded') !== 'true')
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false)
    menu.focus()
  }
})

const video = $('video')
const chapters = [...document.querySelectorAll('[data-time]')]
function playAt(time) {
  video.currentTime = time
  video.play().catch(() => { /* Native controls and the MP4 link remain available. */ })
  video.scrollIntoView({block:'center'})
}
$('#watch').onclick = event => {
  event.preventDefault()
  playAt(0)
}
chapters.forEach(button => button.onclick = () => playAt(Number(button.dataset.time)))
video.ontimeupdate = () => {
  const current = chapters.filter(button => Number(button.dataset.time) <= video.currentTime).pop()
  for (const button of chapters) {
    if (button === current) button.setAttribute('aria-current', 'step')
    else button.removeAttribute('aria-current')
  }
}
document.addEventListener('locale', () => {
  menu.setAttribute('aria-label', localize('Menu', '导航菜单'))
  for (const track of video.textTracks) track.mode = track.language === language ? 'showing' : 'disabled'
  video.setAttribute('aria-label', localize('Android sample workspace demo', 'Android 示例工作区演示'))
  $('.phone img').alt = localize('Claude Code requesting permission while Codex runs', 'Claude Code 等待授权，Codex 正在运行')
})

// Draw the contour lines once per layout change. No render loop on idle devices.
const canvas = $('canvas')
function drawContours() {
  const w = canvas.clientWidth, h = canvas.clientHeight
  const scale = Math.min(devicePixelRatio, 2)
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(w * scale / 1000, h * scale / 700)
  const color = getComputedStyle(canvas).getPropertyValue('--wave')
  const stroke = ctx.createLinearGradient(0, 0, 1000, 0)
  for (const [x,a] of [[0,0],[.18,.1],[.4,.53],[.69,.62],[1,.33]]) {
    stroke.addColorStop(x, 'rgba(' + color + ',' + a + ')')
  }
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1
  for (let i = 0; i < 76; i++) {
    const t = i / 75
    ctx.beginPath()
    ctx.moveTo(0, 500 + 240*t)
    ctx.bezierCurveTo(220, 530 - 270*t, 260, 200 + 570*t, 555, 385 + 110*t)
    ctx.bezierCurveTo(795, 545 - 290*t, 820, -45 + 680*t, 1050, 115 + 360*t)
    ctx.stroke()
  }
}
new ResizeObserver(drawContours).observe(canvas)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawContours)

const download = $('#download'), progress = $('progress'), statusLine = $('#status')
let apk
async function fetchFile(url, options = {}) {
  const response = await fetch(url, {...options, signal: AbortSignal.timeout(45000)})
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response
}
async function loadRelease() {
  download.disabled = true
  try {
    const data = await (await fetchFile('manifest.json', {cache:'no-store'})).json()
    const files = data.companion.assets
    const base = new URL(data.companion.versioned_manifest)
    const safe = /^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_./-]+$/
    const dir = new URL('.', base).href
    if (!safe.test(dir) || !['arm64','amd64'].every(arch => files.includes(dir + 'herdr-mobile-macos-' + arch))
        || !data.apk?.bytes || !data.apk.sha256 || !data.apk.chunks?.length) throw new Error('manifest')

    apk = data.apk
    $('#version').textContent = 'v' + data.version
    $('#meta').textContent = '· v' + data.version + ' (' + data.version_code + ') · ' + (apk.bytes / 1048576).toFixed(1) + ' MiB'
    $('#hash code').textContent = apk.sha256
    $('#hash').hidden = false
    $('#commands').textContent = [
      'arch=$(uname -m)',
      '[ "$arch" = x86_64 ] && arch=amd64',
      'bin="$HOME/.local/bin/herdr-mobile"',
      'mkdir -p "$HOME/.local/bin" &&',
      'curl -fSL "' + dir + 'herdr-mobile-macos-$arch" -o "$bin.new" &&',
      'chmod +x "$bin.new" && mv "$bin.new" "$bin" &&',
      '"$bin" start --routes lan &&',
      '"$bin" pair',
    ].join('\n')
    $('#copy').disabled = false
    statusLine.textContent = ''
  } catch {
    statusLine.textContent = localize('Release unavailable. Tap Download APK to retry.', '暂时无法获取版本，点下载 APK 重试。')
  } finally {
    download.disabled = false
  }
}
$('#copy').disabled = true
$('#copy').onclick = async () => {
  const source = $('#commands')
  try {
    await navigator.clipboard.writeText(source.textContent)
    $('#copy').textContent = localize('Copied', '已复制')
  } catch {
    window.getSelection().selectAllChildren(source)
    $('#copy').textContent = localize('Select & copy', '请手动复制')
  }
  setTimeout(() => { $('#copy').textContent = localize('Copy', '复制') }, 2200)
}
async function matches(buffer, expected) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('') === expected
}
async function getPart(chunk) {
  for (let attempt = 0; ; attempt++) {
    try {
      const url = new URL(chunk.path, location.href)
      url.searchParams.set('v', chunk.sha256.slice(0, 12))
      const response = await fetchFile(url, {cache: attempt ? 'reload' : 'force-cache'})
      const buffer = await response.arrayBuffer()
      if (buffer.byteLength !== chunk.bytes || !await matches(buffer, chunk.sha256)) throw new Error('SHA-256')
      return buffer
    } catch (error) {
      if (attempt === 2) throw error
      await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)))
    }
  }
}
download.onclick = async () => {
  if (!apk) await loadRelease()
  if (!apk) return
  if (!crypto.subtle) {
    statusLine.textContent = localize('Use HTTPS to verify this download.', '请通过 HTTPS 打开官网以校验下载。')
    return
  }
  download.disabled = true
  progress.hidden = false
  progress.value = 0
  statusLine.textContent = localize('Downloading…', '正在下载…')
  let cursor = 0, loaded = 0, stopped = false
  const parts = new Array(apk.chunks.length)
  const start = performance.now()
  async function worker() {
    while (!stopped && cursor < parts.length) {
      const i = cursor++
      const buffer = await getPart(apk.chunks[i])
      if (stopped) return
      parts[i] = buffer
      loaded += buffer.byteLength
      progress.value = loaded * 100 / apk.bytes
      const speed = loaded / 1048576 / Math.max(.1, (performance.now() - start) / 1000)
      statusLine.textContent = Math.round(progress.value) + '% · ' + speed.toFixed(1) + ' MiB/s'
    }
  }
  try {
    await Promise.all(Array.from({length: Math.min(6, parts.length)}, worker))
    const file = new Blob(parts, {type:'application/vnd.android.package-archive'})
    if (file.size !== apk.bytes || !await matches(await file.arrayBuffer(), apk.sha256)) throw new Error('SHA-256')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = apk.filename || 'Herdr-Mobile.apk'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    statusLine.textContent = localize('SHA-256 verified. Check your browser downloads.', 'SHA-256 校验通过，请查看浏览器下载记录。')
  } catch {
    stopped = true
    statusLine.textContent = localize('Download or verification failed. Tap Download APK to retry.', '下载或校验失败，请点下载 APK 重试。')
  } finally {
    download.disabled = false
    progress.hidden = true
  }
}
loadRelease()

// Keep the guide usable as native disclosure panels without JavaScript.
const search = $('#find-feature')
const topics = [...document.querySelectorAll('[data-topic]')]
const groups = [...document.querySelectorAll('[data-group]')].map(panel => ({
  panel,
  title: panel.querySelector('summary').textContent.toLowerCase(),
  entries: [...panel.querySelectorAll('dl > div')].map(row => ({row, text: row.textContent.toLowerCase()}))
}))
let topic = 'all'
function filterFeatures() {
  const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
  let total = 0, categories = 0
  for (const {panel, title, entries} of groups) {
    const included = topic === 'all' || panel.dataset.group === topic
    // A heading like “screenshots, voice & alerts” should not turn a search
    // for screenshots into three unrelated results.
    const direct = entries.some(({text}) => words.every(word => text.includes(word)))
    let matches = 0
    for (const {row, text} of entries) {
      row.hidden = !included || !words.every(word => text.includes(word) || (!direct && title.includes(word)))
      if (!row.hidden) matches++
    }
    panel.hidden = !matches
    if (matches) categories++
    total += matches
  }
  for (const {panel} of groups) {
    panel.open = !panel.hidden && (words.length > 0 || categories === 1)
  }
  for (const button of topics) button.setAttribute('aria-pressed', String(button.dataset.topic === topic))
  $('#no-results').hidden = total !== 0
  $('#feature-count').textContent = localize(
    categories + (categories === 1 ? ' topic' : ' topics') + ' · ' + total + (total === 1 ? ' task' : ' tasks'),
    categories + ' 组功能 · ' + total + ' 项操作'
  )
}
function selectTopic(id) {
  topic = id
  search.value = ''
  filterFeatures()
}
for (const button of topics) button.onclick = () => selectTopic(button.dataset.topic)
search.oninput = () => {
  topic = 'all'
  filterFeatures()
}
function showLinkedFeature() {
  const group = groups.find(({panel}) => '#' + panel.id === location.hash)
  if (!group) return
  selectTopic('all')
  group.panel.open = true
  group.panel.scrollIntoView()
}
window.addEventListener('hashchange', showLinkedFeature)
document.addEventListener('locale', () => {
  search.placeholder = localize('Search Git, screenshots, tokens…', '搜索 Git、截图、额度…')
  search.setAttribute('aria-label', localize('Search all features', '搜索全部功能'))
  const opened = groups.filter(({panel}) => panel.open)
  filterFeatures()
  for (const {panel} of opened) panel.open = true
})
$('#feature-tools').hidden = false
showLinkedFeature()
