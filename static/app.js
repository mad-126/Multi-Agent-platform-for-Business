const $=s=>document.querySelector(s)
const main=$('main'), alertBox=$('[role=alert]')
const tr=(a,b)=>language==='ru'?b:a
let language=localStorage.lang || (navigator.language.startsWith('ru')?'ru':'en')
let S, page='home', step=0, draft={}, link='', sample='', filename='', report, busy=false
let token=/^#mission\d+$/.test(location.hash)?'':location.hash.slice(1)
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
 const messages={
 enroll:tr('Set up two-step verification first. Reload to continue.','Сначала настройте 2FA. Обновите страницу для продолжения.'),
 uncited:tr('No exact source quote returned. The local report is still available.','Модель не вернула точную цитату. Локальный отчёт доступен.'),
 noevidence:tr('Accept at least one result before AI analysis.','Для анализа ИИ примите хотя бы один результат.'),
 localonly:tr('This content is restricted to local models. Select Ollama.','Эти данные можно обрабатывать только локально. Выберите Ollama.'),
 slowdown:tr('Too many attempts. Try again in ten minutes.','Слишком много попыток. Повторите через десять минут.'),
 cycle:tr('A department cannot report to itself.','Отдел не может подчиняться сам себе.'),
 badfile:tr('Check your PDF, PNG, JPEG, DOCX, XLSX or UTF-8 TXT file.','Проверьте PDF, PNG, JPEG, DOCX, XLSX или TXT в UTF-8.'),
 emptydoc:tr('No text found. Try a clearer scan.','Текст не найден. Попробуйте более чёткий скан.'),
 ocr:tr('OCR failed. Check Tesseract, eng and rus, or try a smaller scan.','Ошибка OCR. Проверьте Tesseract, eng и rus или уменьшите скан.'),
 scanlimit:tr('Split the PDF into batches of up to 5 scanned pages.','Разделите PDF на части до 5 сканов в каждой.'),
 oversize:tr('Import or selection exceeds the size limit.','Превышен размер файла или выбранных фрагментов.'),
 libraries:tr('Install requirements.txt and restart YRVAL OS.','Установите зависимости из requirements.txt и перезапустите YRVAL OS.'),
 picksource:tr('Choose 1–5 excerpts and enter a question.','Выберите 1–5 фрагментов и введите вопрос.'),
 badplan:tr('Invalid plan. Use Match locally or edit the team manually.','Некорректный план. Нажмите «Подобрать локально» или выберите команду вручную.'),
 budget:tr('Monthly spending threshold reached. Contact the owner.','Месячный лимит исчерпан. Обратитесь к владельцу.'),
 running:tr('Wait for your current task to finish.','Дождитесь завершения текущей задачи.'),
 unpriced:tr('Select a model with both rates set.','Выберите модель с обоими тарифами.'),

 inuse:tr('Reassign agents before removing this model.','Сначала переназначьте агентов на другую модель.'),
 changed:tr('Data changed. Refresh and confirm again.','Данные изменились. Обновите страницу и подтвердите ещё раз.'),
 missing:tr('Assign a model to each selected agent under Agents.','Назначьте модель каждому участнику в разделе «Агенты».'),

 conflict:tr('Conflicting rows for the same metric and period. Nothing was imported.','Конфликт значений за один период. Импорт отменён.'),
 mismatch:tr('Selected agents must match CSV departments.','Выберите агентов из отделов загруженного CSV.'),
 target:tr('A value and target are required.','Нужно значение и цель.'),
 credentials:tr('Check email, password and verification code. Use a fresh code each time.','Проверьте почту, пароль и код. Для каждого действия нужен новый код.'),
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
 if(!r.ok||value.error)throw Error(value.error||'failed')
 return value
}
async function refresh(){
 const previous=S?.me?.email
 S=await request('state')
 if(S.me&&S.me.email!==previous){
  page=['Owner','Department Head'].includes(S.me.role)?'core':S.me.role==='Employee'?'desk':'home'
 }
 render()
}
function render(){
 document.documentElement.lang=language
 document.body.classList.toggle('dark',localStorage.dark==='yes')
 $('#lang').textContent=tr('RU','EN')
 $('#company').innerHTML=S.me?(S.logo?'<img alt="" src="'+esc(S.logo)+'">':'')+esc(S.company):''
 document.body.classList.toggle('inside',!!(S.me&&!token))
 if(demoWeek)return demoPage()
 if(S.enroll)return enrollment()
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
 if(!token){
  $('#enter').insertAdjacentHTML('beforebegin',input('loginOtp',tr('Authenticator code if enabled','Код приложения, если включена 2FA'),'','text',false))
  $('#signin').insertAdjacentHTML('beforeend',btn('recover',tr('Reset password','Восстановить пароль')))
  demoButton($('#signin'))
  on('recover',()=>{
   $('#signin').innerHTML=heading(tr('Reset password','Сброс пароля'))+input('email','Email')+
    input('resetKey',tr('One-time reset key','Одноразовый ключ'),'','password')+
    input('newPass',tr('New password · 12+ characters','Новый пароль · от 12 символов'),'','password')+
    input('loginOtp',tr('Authenticator code if enabled','Код приложения, если включена 2FA'),'','text',false)+
    btn('changePass',tr('Change password','Сменить пароль'),true)+btn('backLogin',tr('Back','Назад'))
   on('backLogin',signin)
   on('changePass',async()=>{
    await request('recover',{email:val('email'),password:val('newPass'),recovery:val('resetKey'),otp:val('loginOtp')})
    signin()
   })
  })
 }
 on('cancel',()=>{token='';render()})
 on('enter',async()=>{await request(token?'join':'login',{...account(),token,otp:val('loginOtp')});token='';await refresh()})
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
 main.innerHTML='<div class="wizard"><aside><small>YRVAL OS　 /　 0.9.4</small><ol>'+steps.map((s,i)=>'<li class="'+(i===step?'current':'')+'"><b>'+(i<step?'✓':i+1)+'</b>'+s+'</li>').join('')+'</ol></aside><section><div class="eyebrow">'+tr('Setup','Настройка')+' · 0'+(step+1)+' / 08</div><h1>'+(step?steps[step]:tr('Welcome to YRVAL OS','Добро пожаловать в YRVAL OS'))+'</h1>'+fields[step]()+(step===7&&S.setupLocked?input('setupToken',tr('Installation secret','Секрет установки'),'','password'):'')+row((step?btn('back',tr('Back','Назад')):'')+btn('next',step===7?tr('Create workspace','Создать пространство'):tr('Continue →','Далее →'),true))+'</section></div>'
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
   const res=await request('setup',{...draft,setupToken:val('setupToken')})
   draft={}
   link=res.ticket
   return refresh()
  }
  step++;wizard()
 })
}

function dashboard(){
 const pages={...(perms('run')?{core:S.me.role==='Owner'?'YRVAL Core':tr('My tasks','Мои задачи'),desk:tr('My workspace','Мой кабинет'),library:tr('Knowledge','База знаний')}:{}),home:tr('Dashboard','Обзор'),decisions:tr('Decisions','Решения'),sources:tr('Data sources','Источники'),assistant:tr('AI assistant','ИИ-помощник'),agents:tr('Agent Hub','Каталог агентов'),reports:tr('Reports','Отчёты'),settings:tr('Settings','Настройки')}
 if(S.me.role==='Owner')pages.activity=tr('Activity','Активность')
 pages.gateway='AI Gateway'
 if(perms('run'))Object.assign(pages,{conversations:tr('AI chat','ИИ-чат')})
 if(S.me.role==='Owner')pages.structure=tr('Departments','Структура')
 pages.security=tr('Security','Безопасность')
 if(!perms('run')){delete pages.decisions;delete pages.sources;delete pages.assistant}
 if(perms('invite'))pages.people=tr('Organization','Организация')
 const head=S.me.role==='Department Head'
 if(head)pages.core=tr('Department','Мой отдел')
 if(S.me.role==='Employee'){
  delete pages.decisions
  delete pages.sources
  pages.desk=tr('My agents','Мои агенты')
 }
 if(!Object.hasOwn(pages,page))page='home'
 const order=S.me.role==='Owner'?['core','home','activity','structure','people','gateway']:head?['core','home','decisions','sources','conversations']:['conversations','desk','core','library','agents']
 const priority=k=>order.includes(k)?order.indexOf(k):100
 main.innerHTML='<nav>'+Object.entries(pages).sort(([a],[b])=>priority(a)-priority(b)).map(([k,v])=>btn(k,v)).join('')+btn('exit',tr('Sign out','Выйти'))+'</nav>'+
 (link?panel(heading(tr('Single-use link · 48 hours','Одноразовая ссылка · 48 часов'))+input('url',tr('Copy and share privately','Скопируйте и передайте лично'),location.origin+'/#'+link)+btn('close',tr('Dismiss','Закрыть'))):'')+
 '<div class="eyebrow">'+esc(S.me.role)+' / '+esc(S.me.dept)+'</div><h1>'+pages[page]+'</h1><section></section>'
 $('#'+page).classList.add('active')
 for(const k of Object.keys(pages))on(k,()=>{page=k;report=null;render()})
 on('exit',async()=>{await request('logout',{});location.reload()})
 on('close',()=>{link='';render()})
 const view=$('section')
 if(S.unit?.lead||S.unit?.agent||S.localOnly)view.insertAdjacentHTML('beforebegin','<small>'+[S.unit.lead,S.unit.agent,S.localOnly?tr('Ollama only','Только Ollama'):''].filter(Boolean).map(esc).join(' · ')+'</small>')
 decorate()
 if(S.notices?.length){
  view.insertAdjacentHTML('beforebegin','<div class="tools">'+btn('inbox',tr('Task reminders','Напоминания')+' · '+S.notices.length)+
   '<small>'+S.notices.slice(0,5).map(n=>'#'+n.id+' · '+esc(n.due)+(n.stamp?' ●':'')).join('　')+'</small></div>')
  on('inbox',async()=>{page='core';await refresh()})
 }
 if(page==='structure')return structurePage(view)
 if(page==='conversations')return conversationPage(view).catch(failure)
 if(page==='security')return securityPage(view).catch(failure)
 if(page==='library')return knowledgePage(view).catch(failure)
 if(page==='core')return corePage(view).catch(failure)
 if(page==='activity')return activityPage(view).catch(failure)
 if(page==='desk')return personalPage(view)
 if(page==='gateway')return gatewayPage(view)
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
  view.innerHTML=panel(heading(tr('Coordinator','Координатор'))+S.agents.map((a,i)=>'<p>↳ '+esc(a.dept)+'　 /　'+esc(a.name)+' · '+esc(a.route||'Default')+' '+(perms('manage')?btn('edit'+i,tr('Edit','Изменить')):'')+'</p>').join(''))+(perms('manage')?btn('create',tr('+ New agent','+ Создать агента'),true):'')+'<div id="editor"></div>'
  if(perms('run'))agentHub(view)
  on('create',()=>editor({}))
  S.agents.forEach((a,i)=>on('edit'+i,()=>editor(a)))
 }
 if(page==='people'){
  const roles=S.me.role==='Owner'?Object.keys(S.roles).filter(k=>k!=='Owner'):['Employee','Guest']
  const canEdit=p=>S.me.role==='Owner'&&p.role!=='Owner'&&Array.isArray(S.suspended)
  const blocked=p=>S.suspended?.includes(p.email)
  const member=(p,i)=>'<div class="accessRow"><div><strong>'+esc(p.name)+'</strong> · '+esc(p.dept)+' · '+esc(p.role)+
   '<br>'+esc(p.email)+(blocked(p)?' · <strong>'+tr('Suspended','Доступ закрыт')+'</strong>':'')+'</div>'+
   (canEdit(p)?btn('access'+i,blocked(p)?tr('Restore access','Вернуть доступ'):tr('Suspend access','Закрыть доступ')):'')+'</div>'
  const events=S.accessEvents?.length?panel(heading(tr('Access changes · latest 50','Изменения доступа · последние 50'))+
   S.accessEvents.map(e=>'<p><strong>'+esc(e.target)+'</strong> · '+(e.suspended?tr('Suspended','Доступ закрыт'):tr('Restored','Доступ возвращён'))+
    '<br>'+esc(e.created)+' UTC · '+esc(e.actor)+'</p>').join('')):''
  view.innerHTML=panel(heading(tr('Members','Сотрудники'))+S.people.map(member).join('')+S.pending.map((p,i)=>'<p>'+esc(p.email)+' '+btn('cancel'+i,tr('Revoke invitation','Отозвать приглашение'))+'</p>').join(''))+events+
   panel(heading(tr('Invite by link','Приглашение по ссылке'))+inviteForm(S.departments,roles)+btn('invite',tr('Generate link','Создать ссылку'),true))+
   (perms('settings')?panel(heading(tr('Custom role','Своя роль'))+input('custom',tr('Role name','Название роли'))+check('run',tr('Run tasks','Запуск задач'))+check('manage',tr('Manage agents','Управление агентами'),false)+check('allow',tr('Invite employees and guests','Приглашение сотрудников и гостей'),false)+save()):'')
  S.people.forEach((p,i)=>on('access'+i,async()=>{
   const suspended=!blocked(p)
   const message=suspended?tr('End all sessions and block new assignments? Existing tasks will be kept.','Завершить все сеансы и запретить новые поручения? Текущие задания сохранятся.'):
    tr('Restore access? This person will need to sign in again.','Вернуть доступ? Сотруднику нужно будет войти заново.')
   if(!confirm(p.email+'\n'+message))return
   await request('access',{email:p.email,suspended})
   await refresh()
  }))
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
  select('agentRoute',tr('Model','Модель'),['Default',...(S.routes||[]).map(r=>r.name)],a.route)+
  area('instruction',tr('Instructions','Инструкции'),a.instruction||templates()[0])+
  (S.model?input('desc',tr('Describe an agent','Опишите агента'))+btn('draft',tr('Draft with AI','Черновик с ИИ')):'')+row(save()))
 box.scrollIntoView()
 templates().forEach((v,i)=>on('t'+i,()=>$('#instruction').value=v))
 on('draft',async()=>{if(confirm(tr('Send this description to ','Передать описание в ')+S.endpoint+'?'))$('#instruction').value=(await request('draft',{approved:true,description:val('desc'),lang:answerLang()})).text})
 on('save',async()=>{await request('agent',{old:a.name,name:val('name'),dept:val('dept'),instruction:val('instruction'),route:val('agentRoute')});await refresh()})
}
function output(r){
 return panel('<div class="eyebrow">'+esc(r.mode==='ai'?'AI':'CSV')+'</div>'+heading(r.prompt)+'<pre>'+esc(r.summary)+'</pre>'+r.reports.map(x=>'<details><summary>'+esc(x.name)+'</summary><pre>'+esc(x.result)+'</pre></details>').join(''))
}
let ai=false
function composer(){
 const routes=catalog()
 ai=!!(routes.length&&(ai||!sample))
 const file=tr('sample.csv','example.csv')
 $('#composer').innerHTML=heading(tr('Ask your team','Задача для команды'))+row(btn('local','CSV',!ai)+btn('ai',(routes.length?'AI':'')||tr('AI · setup required','ИИ · нужна настройка'),ai))+
 (ai?select('coordinator',tr('Summary model','Модель для сводки'),routes.map(r=>r.name))+area('prompt',tr('Task','Задача')):'<p>'+tr('Compare periods and highlight risks. Deterministic calculation without AI.','Сравнение периодов и поиск рисков по формулам без ИИ.')+'</p>')+
 '<details open><summary>'+tr('Participants & data','Участники и данные')+'</summary><div id="participants"></div>'+
 input('file',tr('Upload CSV','Загрузить CSV'),'','file',false)+'<p id="fileName">'+esc(filename)+'</p><a download href="/'+file+'">'+tr('Download sample','Скачать образец')+'</a>'+
 (ai?check('include',tr('Include matching departmental metrics','Передать показатели соответствующих отделов'),false):'')+'</details>'+
 btn('go',tr('Run task →','Выполнить →'),true)+' <span id="progress"></span>'
 on('local',()=>{ai=false;sample=sample||' ';composer()})
 on('ai',()=>{if(!routes.length){if(!perms('settings'))throw Error('denied');page='settings';render()}else{ai=true;composer()}})
 let names=[]
 async function update(text,name){
  let groups
  try{groups=(await request('inspect',{csv:text})).names}catch{throw Error('csv')}
  sample=text;filename=name
  $('#fileName').textContent=name
  names=ai?S.agents.map(a=>a.name):groups
  $('#participants').innerHTML=names.map((n,i)=>check('team'+i,n+(ai?' · '+S.agents[i].dept+' · '+(S.agents[i].route||'Default')+(groups.includes(S.agents[i].dept)?' ✓':''):''))).join('')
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
  const route=val('coordinator')
  const plan=ai?[...team.map(n=>S.agents.find(a=>a.name===n).route||'Default'),route].map(n=>routes.find(r=>r.name===n)):[]
  if(plan.some(r=>!r))throw Error('missing')
  const destinations=plan.map((r,i)=>(team[i]||tr('Summary','Сводка'))+' → '+destination(r)).join('\n')
  if(ai&&!confirm(tr('Send task','Отправить задачу')+(csv?' + '+filename:'')+'\n'+destinations+'\n'+(team.length+1)+tr(' API calls. Charges may apply.',' запросов API. Возможны расходы.')))return
  $('#progress').textContent=tr('Working…','Выполняется…')
  try{
   report=await request('run',{team,prompt,csv,lang:answerLang(),mode:ai?'ai':'local',approved:ai,route,plan})
   await refresh()
   $('#answer').scrollIntoView({behavior:'smooth'})
  }finally{if($('#progress'))$('#progress').textContent=''}
 })
}
window.addEventListener('DOMContentLoaded',()=>refresh().catch(failure))

function catalog(){
 const base=S.model?[{name:'Default',provider:'Company',model:S.model}]:[]
 return base.concat(S.routes||[])
}
function destination(r){
 return r.model+' · '+(S.providers[r.provider]||tr('Unavailable','Недоступно'))
}
function gatewayPage(view,report=S){
 const t=report.totals
 const stats=u=>[u.calls,u.errors,u.measured?u.tokens+' ('+u.measured+')':'—',u.priced?u.usd.toFixed(6)+' ('+u.priced+')':'—']
 const periods=[[7,tr('7 days','7 дней')],[30,tr('30 days','30 дней')],[0,tr('All time','Всё время')]]
 const owner=S.me.role==='Owner',routes=catalog()
 const actions=(r,i)=>btn('probe'+i,tr('Test','Проверить'))+
  (r.name==='Default'?'':btn('remove'+i,tr('Remove','Удалить')))
 const labels=tr(['Name','Provider','Model ID','USD / 1M in · out'],['Название','Сервис','ID модели','USD / млн вход · выход'])
 if(owner)labels.push('')
 const rows=routes.map((r,i)=>[esc(r.name),esc(r.provider),esc(r.model),
  (r.inputRate??'—')+' · '+(r.outputRate??'—'),...(owner?[actions(r,i)]:[])])
 view.innerHTML=panel(heading(tr('Company models','Модели компании'))+
  '<p>'+Object.entries(S.providers).map(([k,v])=>esc(k)+' · '+esc(v)).join('<br>')+'</p>'+
  (rows.length?table(labels,rows):'<p>'+tr('No models yet.','Пока нет моделей.')+'</p>')+
  '<p>'+tr('Default uses Settings. Assign models under Agents. The summary model receives all participating agents’ answers.',
  'Default задаётся в настройках. Назначьте модели в разделе «Агенты». Модель сводки получает ответы всех участников.')+'</p>')+
  (owner?panel(heading(tr('Add model','Добавить модель'))+
  row(input('alias',tr('Name','Название'))+select('source',tr('Provider','Сервис'),Object.keys(S.providers))+input('modelId','Model ID'))+
  row(input('rateIn',tr('Input USD / 1M','Вход USD / млн'),'','number',false)+input('rateOut',tr('Output USD / 1M','Выход USD / млн'),'','number',false))+
  btn('addModel',tr('Add model','Добавить модель'),true)):'')+
  (owner?'<div id="routePolicies"></div>':'')+
  panel(heading(tr('Spend by provider','Расходы по провайдерам'))+
   table(tr(['Provider','Calls','Errors','Tokens','≈ USD'],['Провайдер','Вызовы','Ошибки','Токены','≈ USD']),
    report.byProvider.map(p=>[esc(p.provider),...stats(p)])))+
  budgetPanel(owner)+panel(heading(owner?tr('Company usage','Использование в компании'):tr('My usage','Моё использование'))+
  row(periods.map(([d,label])=>btn('period'+d,label,d===report.days)).join(''))+
  '<p>'+tr('Totals include all calls. Showing up to 200 groups. Parentheses show calls with data. Costs are estimates.',
  'Итог включает все вызовы. Показано до 200 групп. В скобках число вызовов с данными. Стоимость ориентировочная.')+'</p>'+
  table(tr(['Account','Task','Model','Calls','Errors','Tokens','≈ USD'],['Аккаунт','Задача','Модель','Вызовы','Ошибки','Токены','≈ USD']),
  [[tr('Total','Итого'),'','',...stats(t)],...report.usage.map(u=>[esc(u.actor),esc(u.agent||u.kind),esc(u.provider+' · '+u.model),...stats(u)])]))
 for(const [days] of periods)on('period'+days,async()=>{
  const result=await request('usage',{days})
  if(view.isConnected)gatewayPage(view,result)
 })
 if(!owner)return
 modelPolicies()
 S.budgets.forEach((b,i)=>on('setCap'+i,async()=>{
  const field=$('#cap'+i)
  if(field.validity.badInput)throw Error()
  await request('budget',{email:b.email,cap:field.value})
  await refresh()
 }))
 on('addModel',async()=>{
  await request('route',{name:val('alias'),model:val('modelId'),provider:val('source'),inputRate:val('rateIn'),outputRate:val('rateOut')})
  await refresh()
 })
 routes.forEach((r,i)=>{
  on('remove'+i,async()=>{
   if(!confirm(tr('Remove model ','Удалить модель ')+r.name+'?'))return
   await request('route',{name:r.name,remove:true})
   await refresh()
  })
  on('probe'+i,async()=>{
   if(!confirm(tr('Send a test ping? Charges may apply. ','Отправить тестовый запрос? Возможна оплата. ')+destination(r)))return
   const result=await request('probe',{name:r.name,route:r,approved:true})
   await refresh()
   if(!result.ok)throw Error('failed')
   alert(tr('Model responded.','Модель ответила.'))
  })
 })
}

let activeAgent
function budgetPanel(owner){
 const rows=S.budgets.map((b,i)=>[esc(b.email),b.spent.toFixed(6),b.unknown,
  owner?input('cap'+i,'USD',b.cap??'','number',false)+btn('setCap'+i,tr('Save','Сохранить')):b.cap??'—'])
 return panel(heading(tr('Monthly spending · UTC','Расходы за месяц · UTC'))+
  '<p>'+tr('Blank means unlimited. Zero pauses AI. A task may exceed the threshold. New tasks then stop. Limited accounts require both model rates.',
  'Пустое поле снимает лимит. Ноль отключает ИИ. Задача может превысить порог, после чего новые запросы остановятся. Для ограниченных аккаунтов нужны оба тарифа модели.')+'</p>'+
  table(tr(['Account','≈ USD','Unpriced calls','Limit'],['Аккаунт','≈ USD','Без оценки','Лимит']),rows))
}
function personalPage(view){
 const routes=catalog().filter(r=>Object.hasOwn(S.providers,r.provider))
 const mine=S.personal, current=mine.find(a=>a.id===activeAgent)||mine[0]
 const b=S.budgets.find(x=>x.email===S.me.email)
 const status=b.cap===null?tr('No limit','Без лимита'):'$'+b.cap
 view.innerHTML='<div class="deskBanner"><div><small>'+esc(S.me.dept)+'</small><h2>'+esc(S.me.name)+'</h2></div><div><small>'+
  tr('This month · estimated','За месяц · оценка')+'</small><h2>$'+b.spent.toFixed(4)+' / '+status+'</h2>'+(b.unknown?'<small>'+tr('Unpriced calls · ','Вызовы без оценки · ')+b.unknown+'</small>':'')+'</div></div>'+
  '<div class="deskLayout"><div class="panel agentList">'+heading(tr('My agents','Мои агенты'))+
  mine.map(a=>btn('mine'+a.id,a.name,a===current)).join('')+
  btn('newPersonal',tr('+ Create agent','+ Создать агента'))+
  '<p>'+tr('Only you can open these chats in the app. Usage is visible to the owner.',
  'В приложении чаты доступны только вам. Владелец видит статистику использования.')+'</p></div><div id="conversation" class="panel"></div></div>'
 const box=$('#conversation')
 function edit(a){
  if(!routes.length){
   box.innerHTML=heading(tr('A model is required','Нужна модель'))+'<p>'+tr('Ask the owner to connect a model in AI Gateway.','Попросите владельца подключить модель в AI Gateway.')+'</p>'
   return
  }
  box.innerHTML=heading(a.id?tr('Edit agent','Изменить агента'):tr('Create a personal agent','Создайте личного агента'))+
   input('personalName',tr('Name','Имя'),a.name)+select('personalModel',tr('Model','Модель'),routes.map(r=>r.name),a.route)+
   area('personalRole',tr('Instructions','Инструкции'),a.instruction||tr('Help me plan my work. Ask for missing details and list the next steps.','Помогай мне планировать работу. Уточняй недостающие детали и перечисляй следующие шаги.'))+
   btn('savePersonal',tr('Save agent','Сохранить агента'),true)
  on('savePersonal',async()=>{
   activeAgent=(await request('personal',{id:a.id,name:val('personalName'),route:val('personalModel'),instruction:val('personalRole')})).id
   await refresh()
  })
 }
 mine.forEach(a=>on('mine'+a.id,()=>{activeAgent=a.id;personalPage(view)}))
 on('newPersonal',()=>edit({}))
 if(!current)return edit({})
 const id=current.id,r=routes.find(x=>x.name===current.route)
 box.innerHTML=row(heading(current.name+' · #'+current.id)+btn('changePersonal',tr('Edit','Изменить')))+
  '<small>'+esc(r?destination(r):tr('Model unavailable. Edit this agent.','Модель недоступна. Измените агента.'))+'</small><div id="thread"></div>'
 on('changePersonal',()=>edit(current))
 const thread=$('#thread')
 request('thread',{id}).then(({turns})=>{
  if(!thread.isConnected)return
  thread.innerHTML='<div class="turns">'+turns.map(t=>'<p class="question">'+esc(t.prompt)+'</p><p>'+esc(t.answer)+'</p>').join('')+'</div>'+
   (r?area('message',tr('What do you need help with?','Чем помочь?'))+
    (turns.length?check('context',tr('Include up to 3 previous exchanges','Добавить до трёх последних пар сообщений'),false):'')+
    btn('sendPersonal',tr('Send →','Отправить →'),true):'')+
   (turns.length?btn('clearChat',tr('Clear history','Очистить историю')):'')
  const list=thread.querySelector('.turns')
  list.scrollTop=list.scrollHeight
  on('sendPersonal',async()=>{
   const prompt=val('message').trim(),context=!!$('#context')?.checked
   if(!prompt||prompt.length>3000)throw Error()
   if(!confirm(tr('Send instructions and message','Отправить инструкции и сообщение')+
    (context?tr(' + recent history',' + недавнюю историю'):'')+' → '+destination(r)+tr('? Charges may apply.','? Возможна оплата.')))return
   await request('chat',{id,prompt,context,turns:turns.slice(-3).map(t=>t.id),approved:true,route:r,lang:answerLang()})
   await refresh()
  })
  on('clearChat',async()=>{
   if(!confirm(tr('Delete all messages for this agent?','Удалить все сообщения этого агента?')))return
   await request('clear',{id})
   await refresh()
  })
 }).catch(failure)
}
