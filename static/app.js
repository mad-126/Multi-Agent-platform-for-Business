const $=s=>document.querySelector(s)
const main=$('main'), alertBox=$('[role=alert]')
const tr=(a,b)=>language==='ru'?b:a
let language=localStorage.lang || (navigator.language.startsWith('ru')?'ru':'en')
let S, page='home', step=0, draft={}, link='', sample='', filename='', report, busy=false
let token=location.hash.slice(1)
if(token) history.replaceState(null,'','/')
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const btn=(id,label,primary=false)=>'<button type="button" id="'+id+'" class="'+(primary?'primary':'')+'">'+esc(label)+'</button>'
const input=(id,title,val='',type='text',required=true)=>'<label>'+esc(title)+'<input id="'+id+'" type="'+type+'" '+(required?'required ':'')+(type==='password'?'autocomplete="new-password" ':'')+'value="'+esc(val)+'"></label>'
const area=(id,title,val='')=>'<label>'+esc(title)+'<textarea required id="'+id+'">'+esc(val)+'</textarea></label>'
const check=(id,title,on=true)=>'<label><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'>'+esc(title)+'</label>'
const select=(id,title,items,chosen)=>'<label>'+esc(title)+'<select id="'+id+'">'+items.map(x=>'<option '+(x===chosen?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>'
const val=id=>$('#'+id)?.value??''
const perms=p=>S.perms.includes(p)
const row=html=>'<div class="row">'+html+'</div>'
const panel=html=>'<div class="panel">'+html+'</div>'
const heading=t=>'<h2>'+esc(t)+'</h2>'
const save=()=>btn('save',tr('Save','Сохранить'),true)
const pref=k=>S.me.email+'/'+k
function failure(e){
 if(e.message==='csv-value'){
  const names={value:tr('value','значение'),target:tr('target','цель')}
  const name=names[e.field]||names.value
  alertBox.textContent=tr('Row '+e.row+', column '+name+': this is not a number. Nothing was imported.','Строка '+e.row+', столбец '+name+': это не число. Импорт отменён.')
  alertBox.hidden=false
  return
 }
 const messages={
 conflict:tr('Conflicting rows for the same metric and period. Nothing was imported.','Конфликт значений за один период. Импорт отменён.'),
 mismatch:tr('Selected agents must match CSV departments.','Выберите агентов из отделов загруженного CSV.'),
 target:tr('A value and target are required.','Нужно значение и цель.'),
 credentials:tr('Check your email and password or sign in again.','Проверьте почту и пароль или войдите заново.'),
 email:tr('Check the email address.','Проверьте адрес почты.'),
 password:tr('Use 12–256 characters for your password.','Пароль должен содержать 12–256 символов.'),
 ticket:tr('Check your invitation and email. Links expire in 48 hours.','Проверьте приглашение и почту. Ссылка действует 48 часов.'),
 exists:tr('Already exists.','Уже существует.'),
 departments:tr('Enter 1–8 distinct departments.','Укажите 1–8 разных отделов.'),
 denied:tr('Permission or model configuration required.','Проверьте права и настройки модели.'),
 failed:tr('Check the provider and server settings.','Проверьте провайдера и сервер.'),
 logo:tr('Use a PNG, JPEG or WebP under 100 KB.','Нужен PNG, JPEG или WebP до 100 КБ.'),
 csv:tr('Check the CSV against the sample.','Сверьте CSV с образцом.')}
 alertBox.textContent=messages[e.message]||tr('Check the fields and selected options.','Проверьте поля и выбранные параметры.')
 alertBox.hidden=false
}
function on(id,fn){
 const el=$('#'+id)
 if(el) el.onclick=async()=>{
  if(busy)return
  alertBox.hidden=true
  busy=true
  el.disabled=true
  try{await fn()}catch(e){failure(e)}finally{el.disabled=false;busy=false}
 }
}
async function request(path,data){
 const r=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 const value=await r.json()
 if(!r.ok){const e=Error(value.error||'failed');e.row=value.row;e.field=value.field;throw e}
 return value
}
async function refresh(){
 S=await request('state')
 render()
}
function render(){
 document.documentElement.lang=language
 document.body.classList.toggle('dark',localStorage.dark==='yes')
 $('#lang').textContent=tr('RU','EN')
 $('#company').innerHTML=S.me?(S.logo?'<img alt="" src="'+esc(S.logo)+'">':'')+esc(S.company):''
 document.body.classList.toggle('inside',!!(S.me&&!token))
 if(demoWeek)return demoPage()
 if(S.setup)return wizard()
 if(!S.me||token)return signin()
 dashboard()
}
on('lang',()=>{language=localStorage.lang=tr('ru','en');render()})
on('theme',()=>{localStorage.dark=document.body.classList.toggle('dark')?'yes':'no'})
const identity=()=>input('name',tr('Full name','Имя'),draft.name)+input('email','Email',draft.email,'email')+input('password',tr('Password · 12+ characters','Пароль · от 12 символов'),draft.password,'password')
const account=()=>({name:val('name'),email:val('email'),password:val('password')})
function signin(){
 main.innerHTML='<section id="signin" class="panel">'+heading(token?tr('Accept invitation','Принять приглашение'):tr('Sign in','Войти'))+
 (token?identity():input('email','Email','','email')+input('password',tr('Password','Пароль'),'','password'))+btn('enter',tr('Continue','Продолжить'),true)+
 (token?btn('cancel',tr('Cancel','Отмена')):'')+'</section>'
 if(!token)demoButton($('#signin'))
 on('cancel',()=>{token='';render()})
 on('enter',async()=>{await request(token?'join':'login',{...account(),token});token='';await refresh()})
}
function provider(model){
 return '<p>'+esc(S.endpoint)+'</p>'+input('model',tr('Model ID · blank for CSV only','ID модели · оставьте пустым для CSV'),model,'text',false)+
 input('key',tr('Organization API key · optional','Ключ API компании · необязательно'),'','password',false)+
 '<p>'+tr('One shared key. Keys entered here stay in server memory until restart.','Единый ключ. Введённый здесь ключ хранится в памяти сервера до перезапуска.')+'</p>'
}
function inviteForm(depts,roles){
 return input('inviteEmail',tr('Employee email','Почта сотрудника'),'','email',false)+select('dept',tr('Department','Отдел'),depts)+select('role',tr('Role','Роль'),roles,'Employee')
}
const inviteData=()=>({email:val('inviteEmail'),dept:val('dept'),role:val('role')})
const templates=()=>[tr('Analyze performance and propose next steps.','Анализируй показатели и предлагай следующие шаги.'),tr('Summarize customer feedback and recommend improvements.','Обобщай отзывы клиентов и предлагай улучшения.'),tr('Review the plan for risks and missing evidence.','Проверь план на риски и недостающие данные.')]
function wizard(){
 const steps=tr(['Language','Organization','Owner','AI provider','Departments','Agents','Invitation','Dashboard'],['Язык','Организация','Владелец','Провайдер ИИ','Отделы','Агенты','Приглашение','Панель управления'])
 const d=draft.departments||[]
 const fields=[
  ()=>'<p>'+tr('Choose the language for your workspace.','Выберите язык рабочего пространства.')+'</p>'+row(btn('en','English',language==='en')+btn('ru','Русский',language==='ru')),
  ()=>input('orgName',tr('Company name','Название компании'),draft.company)+input('logo',tr('Logo · optional, up to 100 KB','Логотип · необязательно, до 100 КБ'),'','file',false)+(draft.logo?'<img alt="" src="'+esc(draft.logo)+'">':''),
  identity,
  ()=>provider(draft.model??S.defaultModel),
  ()=>area('depts',tr('One per line · up to 8','По одному в строке · до 8'),d.length?d.join('\n'):tr('Sales\nMarketing\nSupport','Продажи\nМаркетинг\nПоддержка')),
  ()=>'<p>'+tr('Choose starter agents. You can edit their instructions later.','Выберите стартовых агентов. Инструкции можно изменить позже.')+'</p>'+d.map((v,i)=>check('a'+i,v,!draft.agents||draft.agents.some(a=>a.dept===v))).join(''),
  ()=>'<p>'+tr('Optional. A single-use link will be generated. No email will be sent.','По желанию. Создадим одноразовую ссылку без отправки письма.')+'</p>'+inviteForm(d,['Employee','Guest','Department Head','Executive','Administrator']),
  ()=>heading(draft.company)+'<p>'+esc(draft.email)+'</p><p>'+esc(d.join(' · '))+'</p><p>'+esc(draft.model||tr('CSV only','Только CSV'))+'</p><p>'+esc(draft.agents.map(a=>a.name).join(' · '))+'</p>'+esc(draft.invite?.email)
 ]
 main.innerHTML='<div class="wizard"><aside><small>YRVAL OS　 /　 0.3</small><ol>'+steps.map((s,i)=>'<li class="'+(i===step?'current':'')+'"><b>'+(i<step?'✓':i+1)+'</b>'+s+'</li>').join('')+'</ol></aside><section><div class="eyebrow">'+tr('Setup','Настройка')+' · 0'+(step+1)+' / 08</div><h1>'+(step?steps[step]:tr('Welcome to YRVAL OS','Добро пожаловать в YRVAL OS'))+'</h1>'+fields[step]()+row((step?btn('back',tr('Back','Назад')):'')+btn('next',step===7?tr('Create workspace','Создать пространство'):tr('Continue →','Далее →'),true))+'</section></div>'
 if(!step)demoButton($('section'))
 for(const l of ['ru','en'])on(l,()=>{language=localStorage.lang=l;wizard()})
 on('back',()=>{step--;wizard()})
 on('next',async()=>{
  for(const el of main.querySelectorAll('input,textarea'))if(!el.reportValidity())return
  if(step===1){
   draft.company=val('orgName').trim()
   const f=$('#logo').files[0]
   if(f){
    if(f.size>100000||!['image/png','image/jpeg','image/webp'].includes(f.type))throw Error('logo')
    draft.logo=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(f)})
   }
  }
  if(step===2){
   if(val('password').length<12)throw Error('password')
   Object.assign(draft,account())
  }
  if(step===3)Object.assign(draft,{model:val('model'),key:val('key')})
  if(step===4){
   const list=val('depts').split('\n').map(s=>s.trim()).filter(Boolean)
   if(!list.length||list.length>8||new Set(list).size!==list.length||list.some(v=>v.length>60))throw Error('departments')
   if(list.join()!==d.join())delete draft.agents
   draft.departments=list
  }
  if(step===5){
   draft.agents=d.filter((_,i)=>$('#a'+i).checked).map(dept=>({dept,name:dept,instruction:templates()[0]}))
   if(!draft.agents.length)throw Error()
  }
  if(step===6)draft.invite=val('inviteEmail')?inviteData():null
  if(step===7){
   const res=await request('setup',draft)
   draft={}
   link=res.ticket
   return refresh()
  }
  step++;wizard()
 })
}

function dashboard(){
 const pages={home:tr('Dashboard','Обзор'),decisions:tr('Decisions','Решения'),sources:tr('Data sources','Источники'),assistant:tr('AI assistant','ИИ-помощник'),agents:tr('Agents','Агенты'),reports:tr('Reports','Отчёты'),settings:tr('Settings','Настройки')}
 if(!perms('run')){delete pages.decisions;delete pages.sources;delete pages.assistant}
 if(perms('invite'))pages.people=tr('Organization','Организация')
 main.innerHTML='<nav>'+Object.entries(pages).map(([k,v])=>btn(k,v)).join('')+btn('exit',tr('Sign out','Выйти'))+'</nav>'+
 (link?panel(heading(tr('Single-use link · 48 hours','Одноразовая ссылка · 48 часов'))+input('url',tr('Copy and share privately','Скопируйте и передайте лично'),location.origin+'/#'+link)+btn('close',tr('Dismiss','Закрыть'))):'')+
 '<div class="eyebrow">'+esc(S.me.role)+' / '+esc(S.me.dept)+'</div><h1>'+pages[page]+'</h1><section></section>'
 $('#'+page).classList.add('active')
 for(const k of Object.keys(pages))on(k,()=>{page=k;report=null;render()})
 on('exit',async()=>{await request('logout',{});location.reload()})
 on('close',()=>{link='';render()})
 const view=$('section')
 decorate()
 if(['home','sources','decisions'].includes(page)&&perms('run')){
   board(view).catch(failure)
   return
 }
 if(page==='assistant'||page==='home'){
  const stats=[[S.agents.length,pages.agents],[S.departments.length,tr('Departments','Отделы')],[S.history.length,tr('Recent reports','Последние отчёты')]]
  if(S.people)stats.push([S.people.length,tr('Members','Сотрудники')])
  view.innerHTML=(localStorage[pref('stats')]==='off'?'':'<div class="grid">'+stats.map(([n,v])=>'<div class="stat">'+v+'<b>'+n+'</b></div>').join('')+'</div>')+
   (perms('run')?panel('<div id="composer"></div>'):'')+'<div id="answer"></div>'
  if(perms('run'))composer()
  if(report||localStorage[pref('last')]!=='off'&&S.history.length)$('#answer').innerHTML=output(report||S.history[0])
 }
 if(page==='reports')view.innerHTML=S.history.map(r=>'<details><summary>'+esc(r.prompt)+'</summary>'+output(r)+'</details>').join('')||tr('No reports yet.','Пока нет отчётов.')
 if(page==='settings'){
  view.innerHTML=panel(heading(tr('Assistant preferences','Настройки помощника'))+check('stats',tr('Show counters','Показывать показатели'),localStorage[pref('stats')]!=='off')+check('last',tr('Show latest report','Показывать последний отчёт'),localStorage[pref('last')]!=='off')+select('answerLang',tr('Answer language','Язык ответов'),['English','Русский'],localStorage[pref('answer')]||tr('English','Русский'))+save())+
  (perms('settings')?panel(heading(tr('Shared provider','Общий провайдер'))+provider(S.model)+'<p>'+tr('Key loaded','Ключ загружен')+' · '+(S.keyed?'✓':'—')+'</p>'+btn('provider',tr('Update provider','Обновить провайдера'))):'')
  on('save',()=>{for(const k of ['stats','last'])localStorage[pref(k)]=$('#'+k).checked?'on':'off'
   localStorage[pref('answer')]=val('answerLang');page='home';render()})
  on('provider',async()=>{await request('provider',{model:val('model'),key:val('key')});await refresh()})
 }
 if(page==='agents'){
  view.innerHTML=panel(heading(tr('Coordinator','Координатор'))+S.agents.map((a,i)=>'<p>↳ '+esc(a.dept)+'　 /　'+esc(a.name)+' '+(perms('manage')?btn('edit'+i,tr('Edit','Изменить')):'')+'</p>').join(''))+(perms('manage')?btn('create',tr('+ New agent','+ Создать агента'),true):'')+'<div id="editor"></div>'
  on('create',()=>editor({}))
  S.agents.forEach((a,i)=>on('edit'+i,()=>editor(a)))
 }
 if(page==='people'){
  const roles=S.me.role==='Owner'?Object.keys(S.roles).filter(k=>k!=='Owner'):['Employee','Guest']
  view.innerHTML=panel(heading(tr('Members','Сотрудники'))+S.people.map(p=>'<p>'+esc([p.name,p.email,p.dept,p.role].join(' · '))+'</p>').join('')+S.pending.map((p,i)=>'<p>'+esc(p.email)+' '+btn('cancel'+i,tr('Revoke invitation','Отозвать приглашение'))+'</p>').join(''))+
   panel(heading(tr('Invite by link','Приглашение по ссылке'))+inviteForm(S.departments,roles)+btn('invite',tr('Generate link','Создать ссылку'),true))+
   (perms('settings')?panel(heading(tr('Custom role','Своя роль'))+input('custom',tr('Role name','Название роли'))+check('run',tr('Run tasks','Запуск задач'))+check('manage',tr('Manage agents','Управление агентами'),false)+check('allow',tr('Invite employees and guests','Приглашение сотрудников и гостей'),false)+save()):'')
  S.pending.forEach((p,i)=>on('cancel'+i,async()=>{await request('revoke',{email:p.email});link='';await refresh()}))
  on('invite',async()=>{link=(await request('invite',inviteData())).ticket;await refresh();window.scrollTo(0,0)})
  on('save',async()=>{await request('role',{name:val('custom'),permissions:['run','manage','invite'].filter(k=>$('#'+(k==='invite'?'allow':k)).checked)});await refresh()})
 }
}
function answerLang(){return (localStorage[pref('answer')]||tr('English','Русский'))==='English'?'en':'ru'}
function editor(a){
 const box=$('#editor')
 box.innerHTML=panel(input('name',tr('Agent name','Имя агента'),a.name)+select('dept',tr('Department','Отдел'),S.departments,a.dept)+
  row(templates().map((_,i)=>btn('t'+i,tr(['Analyst','Support','Reviewer'],['Аналитик','Поддержка','Рецензент'])[i])).join(''))+
  area('instruction',tr('Instructions','Инструкции'),a.instruction||templates()[0])+
  (S.model?input('desc',tr('Describe an agent','Опишите агента'))+btn('draft',tr('Draft with AI','Черновик с ИИ')):'')+row(save()))
 box.scrollIntoView()
 templates().forEach((v,i)=>on('t'+i,()=>$('#instruction').value=v))
 on('draft',async()=>{if(confirm(tr('Send this description to ','Передать описание в ')+S.endpoint+'?'))$('#instruction').value=(await request('draft',{approved:true,description:val('desc'),lang:answerLang()})).text})
 on('save',async()=>{await request('agent',{old:a.name,name:val('name'),dept:val('dept'),instruction:val('instruction')});await refresh()})
}
function output(r){
 return panel('<div class="eyebrow">'+esc(r.mode==='ai'?'AI':'CSV')+'</div>'+heading(r.prompt)+'<pre>'+esc(r.summary)+'</pre>'+r.reports.map(x=>'<details><summary>'+esc(x.name)+'</summary><pre>'+esc(x.result)+'</pre></details>').join(''))
}
let ai=false
function composer(){
 ai=!!(S.model&&(ai||!sample))
 const file=tr('sample.csv','example.csv')
 $('#composer').innerHTML=heading(tr('Ask your team','Задача для команды'))+row(btn('local','CSV',!ai)+btn('ai',S.model||tr('AI · setup required','ИИ · нужна настройка'),ai))+
 (ai?area('prompt',tr('Task','Задача')):'<p>'+tr('Compare periods and highlight risks. Deterministic calculation without AI.','Сравнение периодов и поиск рисков по формулам без ИИ.')+'</p>')+
 '<details open><summary>'+tr('Participants & data','Участники и данные')+'</summary><div id="participants"></div>'+
 input('file',tr('Upload CSV','Загрузить CSV'),'','file',false)+'<p id="fileName">'+esc(filename)+'</p><a download href="/'+file+'">'+tr('Download sample','Скачать образец')+'</a>'+
 (ai?check('include',tr('Include matching departmental metrics','Передать показатели соответствующих отделов'),false):'')+'</details>'+
 btn('go',tr('Run task →','Выполнить →'),true)+' <span id="progress"></span>'
 on('local',()=>{ai=false;sample=sample||' ';composer()})
 on('ai',()=>{if(!S.model){if(!perms('settings'))throw Error('denied');page='settings';render()}else{ai=true;composer()}})
 let names=[]
 async function update(text,name){
  let groups
  try{groups=(await request('inspect',{csv:text})).names}catch{throw Error('csv')}
  sample=text;filename=name
  $('#fileName').textContent=name
  names=ai?S.agents.map(a=>a.name):groups
  $('#participants').innerHTML=names.map((n,i)=>check('team'+i,n+(ai?' · '+S.agents[i].dept+(groups.includes(S.agents[i].dept)?' ✓':''):''))).join('')
 }
 $('#file').onchange=async e=>{
  const f=e.target.files[0]
  if(!f)return
  try{if(f.size>48000)throw Error('csv');await update(await f.text(),f.name);alertBox.hidden=true}catch(e){failure(e)}
 }
 const pane=$('#composer')
 const ready=sample.trim()?update(sample,filename):fetch('/'+file).then(r=>r.text()).then(t=>{if(pane===$('#composer'))return update(t,file)})
 ready.catch(failure)
 on('go',async()=>{
  await ready
  const team=names.filter((n,i)=>$('#team'+i).checked)
  const prompt=ai?val('prompt'):tr('Department performance','Показатели отделов')
  if(!team.length||!prompt.trim())throw Error()
  const csv=!ai||$('#include').checked?sample:''
  if(ai&&!confirm(tr('Send task','Отправить задачу')+(csv?' + '+filename:'')+' → '+S.endpoint+' · '+(team.length+1)+tr(' API calls. Charges may apply.',' запросов API. Возможны расходы.')))return
  $('#progress').textContent=tr('Working…','Выполняется…')
  try{
   report=await request('run',{team,prompt,csv,lang:answerLang(),mode:ai?'ai':'local',approved:ai})
   await refresh()
   $('#answer').scrollIntoView({behavior:'smooth'})
  }finally{if($('#progress'))$('#progress').textContent=''}
 })
}
window.addEventListener('DOMContentLoaded',()=>refresh().catch(failure))
