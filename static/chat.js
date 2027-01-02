async function streamMessage(data,update){
 const response=await fetch('/message',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 if(!response.headers.get('Content-Type')?.includes('ndjson')){
  const result=await response.json()
  if(result.error)throw Error(result.error)
  return result
 }
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 let pending=''
 while(true){
  const {done,value}=await reader.read()
  if(done)throw Error('failed')
  const lines=(pending+value).split('\n')
  pending=lines.pop()
  for(const line of lines){
   if(!line)continue
   const event=JSON.parse(line)
   if(event.done){
    if(event.done.error)throw Error(event.done.error)
    return event.done
   }
   update(event.index,event.delta)
  }
 }
}

async function conversationPage(view,id=null,preferred='',project=''){
 const {items}=await request('conversations',{})
 const current=items.find(c=>c.id===id)
 const {turns}=current?await request('conversation',{id}):{turns:[]}
 if(!view.isConnected)return
 const models=catalog().filter(r=>Object.hasOwn(S.providers,r.provider))
 const refs=new Map()
 const ask=tr('Ask a question','Задайте вопрос')
 const mainModel=preferred||models[0]?.name
 const folders=[...new Set(items.map(c=>c.project))]
 const answer=a=>'<div class="reply"><small>'+esc(a.name+' · '+a.model)+'</small><p>'+esc(a.text)+'</p></div>'
 const message=t=>'<article><div class="question">'+esc(t.prompt)+'</div><div class="compare">'+t.responses.map(answer).join('')+'</div>'+
  (t.refs.length?'<div class="citeRow">'+t.refs.map((ref,i)=>btn('cite'+t.id+'x'+i,'['+(i+1)+'] '+tr('Source','Источник'))).join('')+
   (t.responses.some(r=>!r.cited)?'<small>'+tr('Check missing or invalid citations.','Проверьте отсутствующие или неверные ссылки.')+'</small>':'')+
   '</div><div id="excerpt'+t.id+'"></div>':'')+'</article>'
 const ownerBox=current?'<details class="chatMeta"><summary>'+esc(current.title)+'</summary>'+
  input('chatTitle',tr('Title','Название'),current.title)+input('projectName',tr('Project','Проект'),current.project)+
  check('isStar',tr('Favorite','Избранное'),!!current.favorite)+row(btn('renameChat',tr('Save','Сохранить'))+btn('eraseChat',tr('Delete chat','Удалить чат')))+'</details>':''
 const compose=models.length?'<div class="askBox">'+
   '<textarea id="questionText" maxlength="4000" aria-label="'+ask+'" placeholder="'+ask+'…"></textarea>'+
   '<div id="clipTray"></div><div class="chatControls">'+
   select('chatModel',tr('Model','Модель'),models.map(r=>r.name),mainModel)+
   select('compareModel',tr('Compare with','Сравнить с'),['—',...models.map(r=>r.name)])+
   btn('openSources',tr('+ Sources','+ Источники'))+btn('sendQuestion',tr('Send ↑','Отправить ↑'),true)+'</div>'+
   (current?check('recentContext',tr('Include up to 3 previous questions and first answers','Добавить до трёх последних вопросов и первых ответов'),false):
    input('projectName',tr('Project','Проект'),project||tr('General','Общее')))+
   check('fallbackMode',tr('Use second model only on failure (no streaming)','Вторая модель только при сбое (без потока)'),false)+
   check('liveReply',tr('Stream responses','Потоковый ответ'),true)+
   '<div hidden id="sourcePicker">'+check('chatLocal',tr('Local Only file','Файл только для локальной модели'),!!S.localOnly)+input('chatFile',tr('Save file in private Knowledge · 5 MiB','Сохранить в личной базе знаний · 5 МиБ'),'','file',false)+
   row(input('querySource',tr('Search excerpts','Поиск фрагментов'),'','search',false)+btn('findSources',tr('Find','Найти')))+
   '<div id="sourceResults"></div></div></div>':panel(tr('Ask the owner to connect a model in AI Gateway.','Попросите владельца подключить модель в AI Gateway.'))
 view.innerHTML='<div class="chatLayout"><aside class="chatSide">'+btn('newChat',tr('+ New chat','+ Новый чат'),true)+
  row(input('searchChat',tr('Search history','Поиск по истории'),'','search',false)+btn('goSearch','↵'))+
  select('chatFolder',tr('Project','Проект'),[tr('All projects','Все проекты'),...folders])+
  check('onlyStar',tr('Favorites','Избранное'),false)+'<div id="chatList"></div></aside>'+
  '<div class="chatMain">'+ownerBox+'<div id="chatFlow">'+(turns.length?turns.map(message).join(''):
  '<div class="chatHello"><img src="/mark.svg" width="48" height="48" alt=""><h2>'+tr('What are you working on?','Над чем работаем?')+'</h2><p>'+
  tr('Ask one model or compare two answers using the same evidence.','Задайте вопрос одной модели или сравните два ответа по одним источникам.')+'</p></div>')+
  '</div><div id="liveOutput" aria-live="polite"></div>'+compose+'</div></div>'
 const load=(chat=null,folder='')=>conversationPage(view,chat,val('chatModel'),folder)
 const folder=()=>folders[$('#chatFolder').selectedIndex-1]
 const list=async()=>{
  const results=val('searchChat')?(await request('conversations',{query:val('searchChat')})).items:items
  if(!view.isConnected)return
  const filtered=results.filter(c=>(!folder()||c.project===folder())&&(!$('#onlyStar').checked||c.favorite))
  $('#chatList').innerHTML=filtered.map(c=>btn('thread'+c.id,(c.favorite?'★ ':'')+c.title,c.id===id)).join('')||
   '<small>'+tr('No conversations','Нет диалогов')+'</small>'
  filtered.forEach(c=>on('thread'+c.id,()=>load(c.id)))
 }
 await list()
 on('goSearch',list)
 $('#searchChat').onkeydown=e=>{if(e.key==='Enter')$('#goSearch').click()}
 $('#chatFolder').onchange=$('#onlyStar').onchange=()=>list().catch(failure)
 on('newChat',()=>load(null,folder()))
 on('renameChat',async()=>{
  await request('organize',{id,title:val('chatTitle'),project:val('projectName'),favorite:$('#isStar').checked})
  await load(id)
 })
 on('eraseChat',async()=>{
  if(!confirm(tr('Permanently delete this chat? Attached files stay in Knowledge.','Удалить чат навсегда? Прикреплённые файлы останутся в базе знаний.')))return
  await request('organize',{id,delete:true})
  await load()
 })
 const excerpt=r=>'<blockquote><small>'+esc(r.title)+' · '+esc(r.location)+'</small><p>'+esc(r.body)+'</p></blockquote>'
 turns.forEach(t=>t.refs.forEach((ref,i)=>on('cite'+t.id+'x'+i,async()=>{
  const box=$('#excerpt'+t.id)
  box.innerHTML=''
  box.innerHTML=excerpt((await request('citation',{refs:[ref]})).sources[0])
 })))
 const flow=$('#chatFlow')
 flow.scrollTop=flow.scrollHeight
 if(!models.length)return
 const clips=()=>{
  $('#clipTray').innerHTML=[...refs.values()].map((r,i)=>btn('drop'+i,'['+(i+1)+'] '+r.title+' · '+r.location+' ×')).join('')
  ;[...refs.keys()].forEach((ref,i)=>on('drop'+i,()=>{refs.delete(ref);clips()}))
 }
 const find=async(doc=null,offset=0)=>{
  const {hits,total}=await request('find',{query:val('querySource'),doc,offset})
  $('#sourceResults').innerHTML=hits.map((r,i)=>excerpt(r)+btn('clip'+i,tr('Attach excerpt','Добавить фрагмент'))).join('')+
   (hits.length?'':tr('No results','Нет совпадений'))+row((offset?btn('prevHits','←'):'')+(offset+hits.length<total?btn('nextHits','→'):''))
  on('prevHits',()=>find(doc,offset-12))
  on('nextHits',()=>find(doc,offset+12))
  hits.forEach((r,i)=>on('clip'+i,()=>{
   if(refs.size>=5&&!refs.has(r.ref))throw Error('oversize')
   refs.set(r.ref,r)
   clips()
  }))
 }
 on('findSources',()=>find())
 on('openSources',async()=>{
  const picker=$('#sourcePicker')
  picker.hidden=!picker.hidden
  if(!picker.hidden)await find()
 })
 const file=$('#chatFile')
 file.accept='.pdf,.txt,.docx,.xlsx,.jpg,.jpeg,.png'
 file.onchange=async()=>{
  const f=file.files[0]
  if(!f)return
  file.disabled=true
  try{
   if(f.size>5*1024*1024)throw Error('oversize')
   const encoded=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('badfile'))
    reader.readAsDataURL(f)
   })
   const doc=await request('upload',{local:$('#chatLocal').checked,scope:'private',title:f.name,file:encoded})
   if(!view.isConnected)return
   $('#querySource').value=''
   await find(doc.id)
  }catch(e){failure(e)}finally{file.disabled=false;file.value=''}
 }
 $('#questionText').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('#sendQuestion').click()}
 on('sendQuestion',async()=>{
  const routes=[models[$('#chatModel').selectedIndex]]
  if($('#compareModel').selectedIndex)routes.push(models[$('#compareModel').selectedIndex-1])
  const prompt=val('questionText').trim()
  if(!prompt||new Set(routes.map(r=>r.provider+' / '+r.model)).size!==routes.length)throw Error('invalid')
  const context=$('#recentContext')?.checked?turns.slice(-3).map(t=>t.id):[]
  const fallback=$('#fallbackMode').checked
  if(fallback&&routes.length!==2)throw Error('invalid')
  const data={fallback,id:current?.id??null,project:val('projectName'),prompt,routes,context,refs:[...refs.keys()],approved:true,lang:answerLang(),stream:$('#liveReply').checked}
  if(!confirm(tr('Send question? Paid calls may apply.','Отправить вопрос? Возможна оплата.')+'\n'+
   (fallback?tr('Fallback enabled','Резервная модель включена')+'\n':'')+routes.map(destination).join('\n')+'\n'+tr('Excerpts','Фрагменты')+': '+refs.size+' · '+tr('Prior turns','Прошлые сообщения')+': '+context.length))return
  const live=$('#liveOutput')
  live.innerHTML='<div class="compare">'+routes.map((r,i)=>'<div class="reply"><small>'+esc(r.name)+'</small><p id="live'+i+'"></p></div>').join('')+'</div>'
  $('#questionText').disabled=true
  try{
   const result=await streamMessage(data,(i,delta)=>$('#live'+i)?.append(document.createTextNode(delta)))
   if(!view.isConnected)return
   await load(result.id)
   if(result.failed.length&&!fallback)failure(Error(result.failed[0].error))
  }finally{
   if(live.isConnected){live.innerHTML='';$('#questionText').disabled=false}
  }
 })
}
