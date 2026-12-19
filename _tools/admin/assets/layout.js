(() => {
  const panel = document.getElementById('panel')
  const tools = document.getElementById("tools")
  document.body.append(tools)
  const fold = document.getElementById("fold")
  fold.onclick = () => {
    const collapsed = panel.classList.toggle("collapsed")
    fold.textContent = collapsed ? "설정 펼치기" : "설정 접기"
  }
  const media = matchMedia('(max-width: 768px)')
  const mode = () => media.matches ? 'small' : 'large'
  const targets = new Map()
  for (const name of ['archive-title','category-menu','archive-calendar','post-card']) {
    for (const el of document.querySelectorAll('.'+name)) {
      targets.set(el, el.getAttribute('href') || name)
    }
  }
  const initial = JSON.parse(panel.dataset.layout) || {}
  let layout = structuredClone(initial)
  let selected, drag
  const frame = document.createElement('div')
  frame.id = 'resize-frame'
  frame.hidden = true
  document.body.append(frame)
  for (const direction of ['nw','ne','sw','se']) {
    const grip = document.createElement('span')
    grip.dataset.corner = direction
    frame.append(grip)
  }
  function align() {
    frame.hidden = !selected
    if (!selected) return
    const r = selected.getBoundingClientRect()
    Object.assign(frame.style, {left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'})
  }
  function paint(el) {
    const values = layout[mode()]?.[targets.get(el)]
    el.style.translate = values ? values[0]+'vw '+values[1]+'px' : ''
    el.style.scale = values ? String(values[2]/100) : ''
  }
  function refresh() {
    drag = selected = null
    targets.forEach((_,el)=>paint(el))
    align()
  }
  refresh()
  media.addEventListener('change',refresh)
  window.addEventListener('scroll',align)
  window.addEventListener('resize',align)
  new ResizeObserver(align).observe(document.body)
  window.ownerLayout = {
    read: () => layout,
    reset() { layout = {}; refresh() },
    toggle() {
      layout = structuredClone(initial)
      document.body.classList.toggle('arranging',!panel.hidden)
      refresh()
    }
  }
  function target(event) {
    return event.target.closest('.archive-title,.category-menu,.archive-calendar,.post-card')
  }
  document.addEventListener('click',event=>{
    if (!panel.hidden && targets.has(target(event))) {
      event.preventDefault()
      event.stopPropagation()
    }
  },true)
  document.addEventListener('pointerdown',event=>{
    if (panel.hidden || !event.isPrimary || event.button !== 0) return
    const corner = event.target.dataset.corner
    const el = corner ? selected : target(event)
    if (!targets.has(el)) return
    event.preventDefault()
    selected = el
    align()
    const key = targets.get(el)
    const [x,y,s] = layout[mode()]?.[key] || [0,0,100]
    drag = {key,x,y,s,corner,id:event.pointerId,startX:event.clientX,startY:event.clientY,
      rect:el.getBoundingClientRect()}
    event.target.setPointerCapture(event.pointerId)
  },true)
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n))
  document.addEventListener('pointermove',event=>{
    if (!drag || event.pointerId !== drag.id) return
    const {key,x,y,s,corner,rect} = drag
    const dx = event.clientX-drag.startX
    const dy = event.clientY-drag.startY
    const vw = innerWidth/100
    let next = [x,y,s]
    if (corner) {
      const horizontal = dx*(corner.endsWith('e')?1:-1)
      const vertical = dy*(corner.startsWith('s')?1:-1)
      const delta = Math.abs(horizontal)>Math.abs(vertical) ? horizontal/rect.width : vertical/rect.height
      next[2] = clamp(Math.round(s*(1+2*delta)),60,130)
    } else {
      next[0] = clamp(Math.round((x+clamp(dx,-rect.right+48,innerWidth-rect.left-48)/vw)*100)/100,-80,80)
      next[1] = clamp(Math.round(y+dy),-500,500)
    }
    layout[mode()] ||= {}
    layout[mode()][key] = next
    paint(selected)
    align()
  })
  for (const event of ['pointerup','pointercancel','lostpointercapture']) {
    document.addEventListener(event,e=>{if (drag?.id===e.pointerId) drag=null})
  }
})()
