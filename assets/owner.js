(() => {
  const $ = id => document.getElementById(id)
  const status = document.querySelector('#writer [role=status], #panel [role=status]')
  const local = 'http://127.0.0.1:47942'
  const hint = '소유자 Mac에서 편집 서버를 실행하고 로컬 화면에서 작성하세요. PR 병합 후 공개됩니다.'
  function explain() {
    if (location.origin === local) {
      status.textContent = "미리보기 전용 서버에서는 발행할 수 없습니다. 발행 서버에서는 PR 병합 후 공개됩니다."
      return
    }
    status.textContent = hint
    const link = document.createElement('a')
    link.href = local + location.pathname
    link.textContent = '로컬 화면 열기'
    link.target = '_blank'
    link.rel = 'noopener'
    status.append(link)
  }
  explain()
  async function publish(data) {
    if (location.origin !== local) return explain()
    if (!confirm('사진과 내용이 공개 저장소에 올라갑니다. 발행 PR을 만들까요?')) return
    $('save').disabled = true
    status.textContent = '처리 중…'
    try {
      const result = await fetch('/publish', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)})
      if (!result.ok) throw Error()
      const url = await result.text()
      if (!url.startsWith('https://github.com/ocube31/ocube31.github.io/pull/')) throw Error()
      const a = document.createElement('a')
      a.href = url
      a.textContent = '발행 요청 확인 · 병합 후 공개'
      status.replaceChildren(a)
    } catch {
      status.textContent = '요청 실패 · 미리보기 전용 모드, 입력값, GitHub 권한과 기존 PR을 확인하세요.'
      $('save').disabled = false
    }
  }
  if ($('panel')) {
    const style = document.createElement('style')
    document.body.append(style)
    const rules = $('rules')
    const format = () => '.post-card-title { color: '+$('ink').value+'; font-size: '+$('size').value+'px; }\n.post-grid { gap: '+$('gap').value+'px; }'
    function apply() {
      const match = rules.value.trim().match(/^\.post-card-title\s*\{\s*color:\s*(#[a-fA-F0-9]{6});\s*font-size:\s*(\d{2})px;\s*\}\s*\.post-grid\s*\{\s*gap:\s*(\d{1,2})px;\s*\}$/)
      const valid = match && +match[2]>=12 && +match[2]<=40 && +match[3]<=64
      $('save').disabled = !valid
      if (!valid) { status.textContent='색 #RRGGBB, 크기 12~40px, 간격 0~64px만 가능합니다.'; return }
      explain()
      ;[$('ink').value,$('size').value,$('gap').value] = match.slice(1)
      style.textContent = format()
    }
    const sheet = document.querySelector("link[href=\"/assets/owner.css\"]")
    function initialize() {
      style.textContent = ''
      const title = getComputedStyle(document.querySelector('.post-card-title'))
      $('ink').value = '#'+title.color.match(/\d+/g).slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join('')
      $('size').value = parseInt(title.fontSize)
      $('gap').value = parseInt(getComputedStyle(document.querySelector('.post-grid')).gap)
      rules.value = format()
      $('save').disabled = false
      explain()
    }
    $('toggle').onclick = () => {
      $('panel').hidden = !$('panel').hidden
      $('toggle').textContent = $('panel').hidden ? '디자인 편집' : '취소 · 닫기'
      sheet.disabled = false
      initialize()
    }
    rules.oninput = apply
    for (const id of ['ink','size','gap']) $(id).oninput = () => {rules.value=format(); apply()}
    $('reset').onclick = () => {
      document.querySelector('link[href="/assets/owner.css"]').disabled = true
      initialize()
      style.textContent = ' '
    }
    $('save').onclick = () => publish({css:style.textContent === ' ' ? '' : format()})
    return
  }
  const photos = []
  const copy = $('copy')
  const view = document.querySelector('#writer article')
  function invalidate() { $('save').disabled=true; view.replaceChildren() }
  $('writer').oninput = invalidate
  $('photo').onchange = async event => {
    const file = event.target.files[0]
    if (!file) return
    event.target.value=''
    try {
      const img = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1,1920/Math.max(img.width,img.height))
      canvas.width = Math.max(1,Math.round(img.width*scale))
      canvas.height = Math.max(1,Math.round(img.height*scale))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle='white'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      img.close()
      photos.push(canvas.toDataURL('image/jpeg',0.88))
      copy.setRangeText('\n[사진'+photos.length+']\n',copy.selectionStart,copy.selectionEnd,'end')
      invalidate()
    } catch { status.textContent='사진을 읽을 수 없습니다.' }
  }
  $('preview').onclick = () => {
    invalidate()
    const title = $('heading').value.trim()
    if (!title || !copy.value.trim()) {status.textContent='제목과 본문을 입력하세요.'; return}
    const heading = document.createElement('h2')
    heading.textContent = title
    view.append(heading,$('group').value+'\n\n')
    const parts = []
    for (const [i,value] of copy.value.split(/\[사진(\d+)\]/).entries()) {
      if (i%2) {
        if (!photos[value-1]) {status.textContent='사진 번호를 확인하세요.'; return}
        const img = new Image()
        img.src = photos[value-1]
        view.append(img)
        parts.push({image:img.src.split(',')[1]})
      } else { view.append(value); parts.push(value) }
    }
    explain()
    $('save').disabled=false
    $('save').onclick=()=>publish({title,category:$('group').value,parts})
  }
})()
