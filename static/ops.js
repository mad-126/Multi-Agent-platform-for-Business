let demoWeek=0
const icons={
 conversations:'M21 11a9 9 0 0 1-13 8l-5 2 1-6a9 9 0 1 1 17-4 M8 10h8M8 14h5',
 structure:'M9 3h6v5H9z M12 8v5M5 16v-3h14v3M2 16h6v5H2zM16 16h6v5h-6z',
 security:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6z M8 12l3 3 5-6',
 activity:'M2 12h5l3-9 4 18 3-9h5',
 library:'M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3z M12 6v15',
 core:'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 decisions:'M21 12a9 9 0 1 1-9-9 M8 12l4 4 9-11',
 sources:'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0 M3 6v12a9 3 0 0 0 18 0V6 M3 12a9 3 0 0 0 18 0',
 assistant:'M11 3Q10 11 2 12Q10 13 11 21Q12 13 20 12Q12 11 11 3Z M19 2v6 M16 5h6',
 agents:'M8 5a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M4 22v-3a8 7 0 0 1 16 0v3 M2 7v5 M22 7v5',
 reports:'M5 2h10l4 4v16H5z M9 10h6 M9 14h6 M9 18h4',
 people:'M9 2h6v6H9z M2 16h6v6H2z M16 16h6v6h-6z M12 8v4 M5 16v-4h14v4',
 desk:'M3 4h18v13H3z M9 21h6 M12 17v4 M7 9h6 M7 12h9',
 gateway:'M3 5h18v5H3z M3 14h18v5H3z M6 7h2 M6 16h2',
 settings:'M3 7h8m4 0h6M3 17h3m4 0h11 M11 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 exit:'M11 4H4v16h7 M9 12h12m-5-5 5 5-5 5'
}
const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>'
function decorate(){
 for(const el of document.querySelectorAll('nav button'))el.insertAdjacentHTML('afterbegin',icon(el.id))
 $('nav').insertAdjacentHTML('afterbegin','<small>'+tr('WORKSPACE','ПРОСТРАНСТВО')+'</small>')
 $('nav').insertAdjacentHTML('beforeend','<div class="identity"><b>'+esc(S.me.name.slice(0,1))+'</b><div>'+esc(S.me.name)+'<br><small>'+esc(S.me.role)+'</small></div></div>')
}
function demoButton(node){
 node.insertAdjacentHTML('beforeend','<p class="try">'+btn('tryDemo',tr('Explore demo workspace →','Посмотреть демо →'))+'</p>')
 on('tryDemo',()=>{demoWeek=12;page='home';render()})
}
function demoPage(){
 document.body.classList.add('inside')
 $('#company').textContent=tr('Northstar  /  Demo','Northstar  /  Демо')
 const menu={home:tr('Dashboard','Обзор'),decisions:tr('Decisions','Решения'),sources:tr('Data sources','Источники'),exit:tr('Leave demo','Выйти из демо')}
 main.innerHTML='<nav>'+Object.entries(menu).map(([k,t])=>btn(k,t)).join('')+'</nav><div class="eyebrow">'+tr('Central branch   /   Weekly review','Центральный филиал   /   Обзор недели')+'</div><h1>'+menu[page]+'</h1><section></section>'
 const prev=S
 S={me:{name:'Yuriy',role:'Owner'}}
 decorate()
 S=prev
 $('#'+page).classList.add('active')
 for(const k of Object.keys(menu))on(k,()=>{if(k==='exit'){demoWeek=0;page='home'}else page=k;render()})
 board($('section')).catch(failure)
}
const number=v=>v==null?'—':v.toLocaleString(language,{maximumFractionDigits:6})
const label=a=>esc(a.metric)+' · '+esc(a.unit)
const timeText=s=>new Date(s+'T12:00:00').toLocaleDateString(language,{month:'short',day:'numeric',year:'numeric'})
const goalText=a=>a.target==null?'—':(a.goal==='up'?'≥ ':'≤ ')+number(a.target)
const badge=(s,t)=>'<span class="badge '+s+'">'+esc(t)+'</span>'
const verdict=s=>badge(s,({met:tr('On target','В норме'),miss:tr('Off target','Вне цели'),unknown:tr('Unverified','Нет оценки')})[s])
const box=(title,body)=>'<div class="panel"><h3>'+esc(title)+'</h3>'+body+'</div>'
function sparkDescription(readings){
 if(!readings.length)return tr('No readings','Нет замеров')
 const first=readings[0],last=readings.at(-1)
 const value=a=>a.value==null?tr('missing reading','нет замера'):number(a.value)+' '+a.unit
 const start=timeText(first.period)+': '+value(first)
 const summary=tr('Trend: ','Динамика: ')+start+(readings.length>1?' → '+timeText(last.period)+': '+value(last):'')
 if(readings.some(a=>a.value==null))return summary+tr('. Missing reading; chart unavailable.','. Нет замера; график недоступен.')
 if(readings.length<2)return summary+tr('. Not enough readings.','. Недостаточно замеров.')
 return summary
}
function spark(series,i){
 const readings=series.slice(-12),data=readings.map(a=>a.value)
 const name=' role="img" aria-label="'+esc(sparkDescription(readings))+'"'
 if(data.length<2||data.includes(null))return '<div class="gap"'+name+'>—</div>'
 const lo=Math.min(...data),hi=Math.max(...data)
 const points=data.map((v,k)=>(k*240/(data.length-1)).toFixed(2)+','+(hi===lo?27:48-(v-lo)/(hi-lo)*40).toFixed(2))
 const color=series.at(-1).status==='miss'?'#ed8140':'#3476ff'
 return '<svg class="spark"'+name+' viewBox="0 0 240 60" preserveAspectRatio="none"><defs><linearGradient id="t'+i+'" x2="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".21"/><stop offset="1" stop-color="'+color+'" stop-opacity=".01"/></linearGradient></defs><path fill="url(#t'+i+')" d="M0,60 L'+points.join(' ')+' L240,60Z"/><polyline fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round" points="'+points.join(' ')+'"/></svg>'
}
function change(a,b){
 if(b==null||b===0||a.value==null)return '—'
 const d=(a.value-b)/Math.abs(b)*100
 return (d>0?'+':'')+number(+d.toFixed(1))+'%'
}
function table(headers,rows){
 return '<div class="scroll"><table><thead><tr>'+headers.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function evidence(x){
 return esc(x.source)+' · '+tr('row ','стр. ')+x.line+' · '+x.period+' · '+esc(x.department)+' / '+esc(x.branch)
}
function detailsFor(a){
 const b=a.evidence
 return '<details><summary>'+esc(a.task)+'</summary>'+label(a)+' · '+number(a.value)+' → '+number(a.actual)+'<br>'+evidence(a)+'<br>'+(b?evidence(b):tr('No matching measurement yet','Замера за этот период пока нет'))+'<br>'+tr('Created by ','Создал ')+esc(a.author)+'</details>'
}
function actionTable(data){
 if(!data.actions.length)return '<p>'+tr('Select a metric to record a decision.','Выберите показатель для создания решения.')+'</p>'
 return table(tr(['Decision / task','Owner','Due','Execution','Review','Target','Outcome'],['Решение / поручение','Ответственный','Срок','Исполнение','Проверка','Цель','Результат']),data.actions.map(a=>[detailsFor(a),esc(a.owner),timeText(a.due),a.done?badge('met',tr('Done','Готово')):data.lead?btn('done'+a.id,tr('Complete','Завершить')):badge('waiting',tr('Open','В работе')),timeText(a.review),goalText(a)+' '+esc(a.unit),verdict(a.outcome)]))
}
async function board(view){
 const d=await request(demoWeek?'demo':'ledger',demoWeek?{week:demoWeek}:{})
 if(!view.isConnected)return
 const all=d.series,latest=all.map(s=>s.at(-1)),period=latest.map(x=>x.period).sort().at(-1)
 const stale=a=>a.period!==period
 const missed=latest.filter(a=>!stale(a)&&a.status==='miss')
 let html='<div class="tools">'+(period?'<b>'+timeText(period)+'</b>':'')+(demoWeek?btn('switchWeek',demoWeek===12?tr('← Previous week','← Прошлая неделя'):tr('Next week →','Следующая неделя'),true):d.lead&&page==='home'?btn('upload',tr('↑ Import CSV','↑ Импорт CSV'),true):'')+'</div>'
 if(page==='sources'){
  if(d.lead)html+=box(tr('Import weekly metrics','Импорт показателей'),'<p>'+tr('Allowed departments','Доступные отделы')+' · '+esc(d.allowed.join(', '))+'</p><a download href="/week1.csv">CSV · 01</a>　<a download href="/week2.csv">CSV · 02</a>'+input('batch',tr('UTF-8 CSV · 100 KB','CSV в UTF-8 · 100 КБ'),'','file',false)+'<div id="map"></div><div id="preview"></div>')
  html+=box(tr('Source records','Исходные записи'),table(tr(['Metric','Source','Value','Target'],['Метрика','Источник','Значение','Цель']),all.flat().reverse().map(x=>[label(x),evidence(x),number(x.value),goalText(x)])))
  html+=box(tr('Activity log · UTC','Журнал действий · UTC'),table(tr(['Date','Actor','Event','ID'],['Дата','Автор','Событие','ID']),d.events.map(x=>[x.at,esc(x.actor),esc(x.event),x.ref])))
 }else{
  if(page==='home'){
   if(!period)html+=box(tr('Your first weekly review','Первый обзор недели'),'<p>'+tr('Import a CSV or explore a two-week demo with sample data.','Загрузите CSV или откройте демо двух недель с примерами.')+'</p>')
   if(period){
    const cards=all.map((s,i)=>{
     const a=s.at(-1),b=s.at(-2)?.value
     return '<button class="metric" id="metric'+i+'"><span>'+esc(a.metric)+'<small>'+esc(a.department)+' / '+esc(a.branch)+'</small></span><div class="value">'+(a.unit==='USD'?'$':'')+number(a.value)+' <em>'+change(a,b)+'</em></div>'+spark(s,i)+'<div class="goal">'+(stale(a)?badge('waiting',tr('Stale','Устарело')):verdict(a.status))+' '+goalText(a)+' '+esc(a.unit)+'</div></button>'
    }).join('')
    html+='<div class="metrics">'+cards+'</div>'
    const focus=missed[0]
    const pending=latest.filter(x=>stale(x)||x.status==='unknown').length
    html+='<div class="focus"><div>'+icon('assistant')+' '+tr('Weekly focus','Фокус недели')+'</div><h2>'+(focus?esc(focus.metric)+' · '+number(focus.value)+' '+esc(focus.unit)+'　/　'+tr('Target ','Цель ')+goalText(focus):tr('No confirmed misses','Нет подтверждённых отклонений'))+'</h2><span>'+tr('Off target','Вне цели')+' · '+missed.length+'　　 '+tr('Unverified or stale','Нет оценки или устарело')+' · '+pending+'</span>'+(focus?btn('inspectFocus',tr('View evidence →','Проверить данные →')):'')+'</div>'
   }
   html+='<div id="drill"></div>'
  }
  html+=box(tr('Decision follow-up','Контроль решений'),actionTable(d))
 }
 view.innerHTML=html
 if(!period&&page==='home')demoButton(view)
 on('switchWeek',()=>{demoWeek=demoWeek===12?11:12;render()})
 on('upload',()=>{page='sources';render()})
 if($('#batch'))binder()
 all.forEach((s,i)=>on('metric'+i,()=>drill(s,d.lead)))
 on('inspectFocus',()=>drill(all[latest.indexOf(missed[0])],d.lead))
 d.actions.forEach(x=>on('done'+x.id,async()=>{await request('complete',{id:x.id});render()}))
}
function drill(series,lead){
 const a=series.at(-1),b=series.at(-2)
 const offset=k=>new Date(Date.parse(a.period)+k*86400000).toISOString().slice(0,10)
 const make=lead&&a.target!=null&&a.value!=null
 const node=$('#drill')
 const formula=!b||b.value==null||a.value==null?tr('Missing comparison data','Не хватает данных для сравнения'):
  b.value===0?tr('Zero baseline. Absolute change ','Нулевая база. Изменение в единицах ')+number(a.value):
  '('+number(a.value)+' − '+number(b.value)+') / |'+number(b.value)+'| × 100 = '+change(a,b.value)
 node.innerHTML=box(a.metric+' · '+a.unit,'<p>'+evidence(a)+'</p><p>'+tr('Current','Сейчас')+' '+number(a.value)+'　 /　'+tr('Target','Цель')+' '+goalText(a)+'</p><p>'+(b?evidence(b)+'<br>':'')+formula+'</p>'+
 (make?area('task',tr('Decision and next step','Решение и следующий шаг'))+input('owner',tr('Owner','Ответственный'),S.me.name)+row(input('due',tr('Due','Срок'),offset(5),'date')+input('review',tr('Next measurement','Дата замера'),offset(7),'date'))+btn('commit',tr('Confirm decision','Подтвердить решение'),true):'<p>'+tr('Recording requires manager access, a value and a target in a live workspace.','Для записи нужны права руководителя, значение и цель в рабочем пространстве.')+'</p>')+btn('hide',tr('Close','Закрыть')))
 if(!demoWeek&&S.model){
  node.querySelector('.panel').insertAdjacentHTML('beforeend',area('askMetric',tr('Ask about this KPI','Вопрос о показателе'),tr('What should we check first?','Что проверить в первую очередь?'))+btn('explain',tr('Ask AI','Спросить ИИ'))+'<pre id="explanation"></pre>')
  on('explain',async()=>{
   if(!confirm(tr('Send the question and up to two KPI records including department, branch, source names and values? One billable request to ','Отправить вопрос и до двух замеров с отделом, филиалом, именами файлов и значениями? Один платный запрос к ')+S.endpoint))return
   const response=await request('explain',{id:a.id,approved:true,question:val('askMetric'),lang:answerLang()})
   $('#explanation').textContent=response.text
  })
 }
 node.scrollIntoView({block:'center'})
 const id=crypto.randomUUID()
 on('hide',()=>node.replaceChildren())
 on('commit',async()=>{await request('decision',{id:a.id,task:val('task'),owner:val('owner'),due:val('due'),review:val('review'),request:id});page='decisions';render()})
}

function binder(){
 const fields=['department','branch','metric','unit','period','value','target','goal']
 const ru=['Отдел','Филиал','Показатель','Единица','Дата YYYY-MM-DD','Значение','Цель','Направление up/down']
 $('#batch').onchange=async e=>{
  const f=e.target.files[0]
  $('#preview').replaceChildren();$('#map').replaceChildren()
  if(!f)return
  try{
   if(f.size>100000)throw Error('csv')
   const csv=await f.text(),header=csv.split(/\r?\n/)[0],sep=header.includes(';')?';':','
   const cols=header.split(sep).map(v=>v.replace(/^"|"$/g,''))
   if(cols.length<8||cols.length>80)throw Error('csv')
   const key=pref('map/'+JSON.stringify(cols))
   const map=JSON.parse(localStorage.getItem(key)||'{}')
   $('#map').innerHTML='<div class="grid">'+fields.map((k,i)=>select('col'+i,tr(k,ru[i]),cols,map[k]||k)).join('')+'</div>'+btn('previewBtn',tr('Preview','Проверить'))
   $('#map').onchange=()=>$('#preview').replaceChildren()
   on('previewBtn',async()=>{
    const mapping=Object.fromEntries(fields.map((k,i)=>[k,val('col'+i)]))
    const payload={csv,file:f.name,mapping,sep}
    const p=await request('preview',payload)
    $('#preview').innerHTML='<p>'+tr('New rows','Новые строки')+' · '+p.added+' / '+p.total+'</p>'+table(fields,p.preview.map(x=>fields.map(k=>esc(x[k]??'—'))))+(p.added?btn('apply',tr('Confirm import','Подтвердить импорт'),true):'')
    on('apply',async()=>{await request('import',payload);localStorage.setItem(key,JSON.stringify(mapping));page='home';render()})
   })
  }catch(e){failure(e)}
 }
}
