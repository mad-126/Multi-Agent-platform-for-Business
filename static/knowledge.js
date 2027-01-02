async function knowledgePage(view,focusDoc=null){
 const {docs}=await request('library',{})
 if(!view.isConnected)return
 const owner=S.me.role==='Owner'
 const scope={private:tr('Only me','Только я'),department:tr('Department','Отдел'),company:tr('Company','Компания'),accepted:tr('Accepted work','Принятые задачи')}
 const scopes=['private']
 if(['Owner','Administrator','Executive','Department Head'].includes(S.me.role))scopes.push('department')
 if(owner)scopes.push('company')
 const routes=catalog().filter(r=>Object.hasOwn(S.providers,r.provider))
 const helpers=owner?routes.map(route=>({name:'Core · '+route.name,route} )):[]
 for(const agent of S.personal){
  const route=routes.find(r=>r.name===agent.route)
  if(route)helpers.push({name:agent.name+' · '+route.name,route,agent:agent.id})
 }
 const option=(value,label)=>'<option value="'+esc(value)+'">'+esc(label)+'</option>'
 const picker=(id,label,options)=>'<label>'+label+'<select id="'+id+'">'+options+'</select></label>'
 const tag=d=>esc(scope[d.scope]+(d.dept?' · '+d.dept:''))
 const picked=new Map()
 let offset=0
 view.innerHTML='<div class="tools">'+btn('uploadDoc',tr('+ Add source','+ Добавить источник'),true)+'</div><div id="importBox"></div>'+
  '<div class="kbLayout"><div class="panel kbSide">'+heading(tr('Library','Библиотека'))+
  btn('allDocs',tr('All sources','Все источники'))+btn('acceptedDocs',scope.accepted)+
  '<div class="kbDocs">'+docs.map(d=>'<button id="doc'+d.id+'"><b>'+esc(d.title)+(d.local?' · Local Only':'')+'</b><small>'+tag(d)+'</small></button>').join('')+'</div>'+
  '<p>'+tr('Search stays local. Private chats are excluded.','Поиск выполняется локально. Личные чаты не индексируются.')+'</p></div>'+
  '<div class="kbMain"><div class="panel"><div id="kbTitle"></div><div class="kbBar">'+
  input('kbQuery',tr('Search words in titles and text','Поиск по названию и тексту'),'','search',false)+btn('kbSearch',tr('Search','Найти'),true)+'</div>'+
  '<div id="kbHits"></div></div><div id="kbAsk" class="panel">'+heading(tr('Ask about selected sources','Вопрос по выбранным источникам'))+
  '<div id="kbPicked"></div>'+
  (helpers.length?picker('kbHelper',tr('Answer with','Кто ответит'),helpers.map((h,i)=>option(i,h.name)).join(''))+
  area('kbQuestion',tr('Question','Вопрос'))+btn('kbAnswer',tr('Review & ask','Проверить и спросить'),true):
  '<p>'+tr('Connect a model or create a personal agent to ask questions.','Для вопросов подключите модель или создайте личного агента.')+'</p>')+
  '<div id="kbResponse"></div></div></div></div>'
 on('uploadDoc',()=>{
  const box=$('#importBox')
  box.innerHTML=panel(heading(tr('Add a document or note','Добавить документ или заметку'))+
   row(picker('kbType',tr('Source','Источник'),option('file',tr('File','Файл'))+option('note',tr('Note','Заметка')))+
   picker('kbScope',tr('Who can read this?','Кто увидит материал?'),scopes.map(s=>option(s,scope[s]+(s==='department'?' · '+S.me.dept:'')+(s==='department'&&!owner?tr(' + owner',' + владелец'):''))).join('')))+
   check('kbLocal',tr('Local Only · block cloud processing','Local Only · запретить облачную обработку'),!!S.localOnly)+
   '<div id="kbFileBox">'+input('kbFile','PDF · PNG · JPEG · DOCX · XLSX · TXT · 5 MB','','file')+
    '<small>'+tr('Local OCR · English + Russian · up to 5 scanned PDF pages. Verify recognized figures.',
    'Локальное OCR · русский и английский · до 5 сканов в PDF. Сверяйте распознанные цифры.')+'</small></div>'+
   '<div id="kbNoteBox" hidden>'+input('kbName',tr('Title','Название'))+area('kbText',tr('Note','Заметка'))+'</div>'+
   '<p>'+tr('Only extracted text is saved. Check the visibility and remove confidential content before sharing.',
   'Сохраняется извлечённый текст. Перед публикацией проверьте доступ и уберите конфиденциальные данные.')+'</p>'+
   row(btn('kbSave',tr('Add to library','Добавить в базу'),true)+btn('kbCancel',tr('Cancel','Отмена'))))
  $('#kbFile').accept='.pdf,.xlsx,.docx,.txt,.png,.jpg,.jpeg'
  $('#kbType').onchange=()=>{
   $('#kbNoteBox').hidden=val('kbType')!=='note'
   $('#kbFileBox').hidden=!$('#kbNoteBox').hidden
  }
  on('kbCancel',()=>box.innerHTML='')
  on('kbSave',async()=>{
   const data={scope:val('kbScope'),local:$('#kbLocal').checked}
   if(val('kbType')==='note'){
    data.title=val('kbName')
    data.note=val('kbText')
   }else{
    const file=$('#kbFile').files[0]
    if(!file)throw Error('badfile')
    if(file.size>5*1024*1024)throw Error('oversize')
    data.title=file.name
    data.file=await new Promise((resolve,reject)=>{
     const reader=new FileReader()
     reader.onload=()=>resolve(reader.result.split(',')[1])
     reader.onerror=()=>reject(Error('badfile'))
     reader.readAsDataURL(file)
    })
   }
   if(data.scope!=='private'&&!confirm(tr('Share this text with ','Открыть текст для ')+$('#kbScope').selectedOptions[0].text+'?'))return
   const saved=await request('upload',data)
   await knowledgePage(view,saved.id)
  })
 })
 function selected(){
  $('#kbPicked').innerHTML='<small>'+tr('Selected','Выбрано')+' · '+picked.size+' / 5</small>'+
   [...picked.values()].map((s,i)=>'<details><summary>['+(i+1)+'] '+esc(s.title+' · '+s.location)+'</summary><p>'+esc(s.body)+'</p>'+btn('drop'+s.ref,tr('Remove selection','Убрать'))+'</details>').join('')
  for(const s of picked.values())on('drop'+s.ref,()=>{
   picked.delete(s.ref)
   if($('#pick'+s.ref))$('#pick'+s.ref).checked=false
   selected()
  })
 }
 selected()
 async function find(doc,start=0){
  const query=val('kbQuery')
  const result=await request('find',{doc,query,offset:start})
  if(!view.isConnected)return
  offset=start
  focusDoc=doc
  const current=docs.find(d=>d.id===doc)
  const title=current?.title||(doc==='accepted'?scope.accepted:tr('All sources','Все источники'))
  for(const el of view.querySelectorAll('.kbSide button'))el.classList.toggle('active',el.id===(current?'doc'+doc:doc==='accepted'?'acceptedDocs':'allDocs'))
  $('#kbTitle').innerHTML='<div class="coreLine">'+heading(title)+(current?.removable?btn('kbDelete',tr('Delete','Удалить')):'')+'</div>'
  on('kbDelete',async()=>{
   if(!confirm(tr('Permanently remove this source and its text?','Удалить этот источник и его текст навсегда?')))return
   await request('forget',{id:doc})
   await knowledgePage(view)
  })
  $('#kbHits').innerHTML='<p>'+tr('Matches','Найдено')+' · '+result.total+'</p>'+result.hits.map(s=>
   '<article>'+check('pick'+s.ref,s.title+' · '+s.location,picked.has(s.ref))+
    '<small>'+tag(s)+'</small><p>'+esc(s.body)+'</p></article>').join('')+
   row((offset?btn('kbPrev',tr('Previous','Назад')):'')+(offset+12<result.total?btn('kbNext',tr('Next','Далее')):'')+
    (result.total?btn('toQuestion',tr('Go to question ↓','К вопросу ↓')):''))
  for(const s of result.hits){
   const el=$('#pick'+s.ref)
   el.onchange=()=>{
    if(el.checked&&picked.size>=5){el.checked=false;failure(Error('picksource'));return}
    if(el.checked)picked.set(s.ref,s)
    else picked.delete(s.ref)
    selected()
   }
  }
  on('kbPrev',()=>find(doc,offset-12))
  on('kbNext',()=>find(doc,offset+12))
  on('toQuestion',()=>$('#kbAsk').scrollIntoView({block:'center'}))
 }
 on('kbSearch',()=>find(focusDoc))
 $('#kbQuery').onkeydown=e=>{if(e.key==='Enter')$('#kbSearch').click()}
 for(const [id,doc] of [['allDocs',null],['acceptedDocs','accepted'],...docs.map(d=>['doc'+d.id,d.id])]){
  on(id,()=>{$('#kbQuery').value='';return find(doc)})
 }
 on('kbAnswer',async()=>{
  const h=helpers[Number(val('kbHelper'))],question=val('kbQuestion').trim()
  if(!picked.size||!question)throw Error('picksource')
  const names=[...picked.values()].map(s=>s.title+' · '+s.location).join('\n')
  if(!confirm(tr('Send the question, instructions and these excerpts','Отправить вопрос, инструкции и эти фрагменты')+
   '\n'+names+'\n→ '+destination(h.route)+tr('? Charges may apply.','? Возможна оплата.')))return
  const res=await request('consult',{refs:[...picked.keys()],model:h.route.name,agent:h.agent,route:h.route,question,lang:answerLang(),approved:true})
  const box=$('#kbResponse')
  box.innerHTML=heading(question)+'<p class="coreResult">'+esc(res.text).replace(/\[([1-5])\]/g,(m,n)=>res.sources[n-1]?'<button type="button" class="kbCite" data-source="'+n+'">'+m+'</button>':m)+'</p>'+
   '<p>'+(!res.verifiedNumbers?tr('Missing or invalid citations. ','Ссылки отсутствуют или неверны. '):'')+
   tr('Check the answer against the excerpts below.','Сверьте ответ с фрагментами ниже.')+'</p>'+
   res.sources.map((s,i)=>'<details><summary>['+(i+1)+'] '+esc(s.title+' · '+s.location)+'</summary><p>'+esc(s.body)+'</p></details>').join('')
  for(const button of box.querySelectorAll('.kbCite'))button.onclick=()=>{
   const excerpt=box.querySelectorAll('details')[Number(button.dataset.source)-1]
   excerpt.open=true
   excerpt.scrollIntoView({block:'nearest'})
  }
  box.scrollIntoView({block:'center'})
 })
 await find(focusDoc)
}
