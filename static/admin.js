function structurePage(view){
 const departments=S.units, members=S.people.filter(p=>p.role!=='Owner')
 const none=tr('— None —','— Нет —')
 function branch(parent){
  return departments.filter(d=>d.parent===parent).map(d=>{
   const people=S.people.filter(p=>p.dept===d.name)
   const lead=people.find(p=>p.email===d.lead)
   const team=people.filter(p=>p!==lead).map(p=>'<li>'+esc(p.name+' · '+p.role)+(S.suspended.includes(p.email)?' ⏸':'')+'</li>')
   const bots=S.agents.filter(a=>a.dept===d.name).map(a=>'<li class="bot">AI · '+esc(a.name)+(d.agent===a.name?' ✓':'')+'</li>')
   return '<li><div class="unitName"><b>'+esc(d.name)+'</b><span>'+people.length+'</span>'+(d.local_only?'<span>Ollama</span>':'')+'</div>'+
    '<small>'+esc(lead?tr('Lead · ','Руководитель · ')+lead.name+' · '+lead.email:tr('No lead assigned','Руководитель не назначен'))+'</small>'+
    '<ul class="roster">'+team.join('')+bots.join('')+'</ul><ul class="branch">'+branch(d.name)+'</ul></li>'
  }).join('')
 }
 view.innerHTML='<div class="orgGrid">'+panel(heading(tr('Reporting structure','Структура компании'))+
  '<ul class="orgTree">'+branch(null)+'</ul><p>'+tr('Subdepartments keep their own document permissions.','Подразделения сохраняют собственные права на документы.')+'</p>')+
  '<div>'+panel(heading(tr('Department','Отдел'))+select('chooseUnit',tr('Edit or create','Изменить или создать'),[tr('+ New','+ Создать'),...S.departments])+
   '<div id="unitFields"></div>'+btn('saveUnit',tr('Save department','Сохранить отдел'),true))+
  (members.length?panel(heading(tr('Transfer or change role','Перевод и смена роли'))+select('memberEmail','Email',members.map(p=>p.email))+
   '<div id="memberFields"></div>'+btn('saveMember',tr('Apply and sign out member','Применить и завершить сеансы'))):'')+'</div></div>'
 function unitForm(){
  const u=departments[$('#chooseUnit').selectedIndex-1]
  const leads=S.people.filter(p=>p.dept===u?.name&&p.role==='Department Head'&&!S.suspended.includes(p.email))
  $('#unitFields').innerHTML=(u?'':input('unitName',tr('Name','Название')))+
   select('parentUnit',tr('Parent','Вышестоящий отдел'),[none,...S.departments.filter(d=>d!==u?.name)],u?.parent)+
   (u?select('unitLead',tr('Lead · Department Head role','Руководитель · роль Department Head'),[none,...leads.map(p=>p.email)],u.lead):'')+
   (u?select('unitAgent',tr('Department agent','Агент отдела'),[none,...S.agents.filter(a=>a.dept===u.name).map(a=>a.name)],u.agent):'')+
   check('unitLocal',tr('Members may use only Ollama','Сотрудникам доступна только Ollama'),!!u?.local_only)
 }
 $('#chooseUnit').onchange=unitForm
 unitForm()
 on('saveUnit',async()=>{
  const selected=id=>$('#'+id)?.selectedIndex>0?val(id):null
  await request('department',{name:$('#chooseUnit').selectedIndex?val('chooseUnit'):val('unitName'),parent:selected('parentUnit'),lead:selected('unitLead'),agent:selected('unitAgent'),local:$('#unitLocal').checked})
  await refresh()
 })
 if(members.length){
  const memberForm=()=>{
   const p=members[$('#memberEmail').selectedIndex]
   $('#memberFields').innerHTML=select('memberDept',tr('Department','Отдел'),S.departments,p.dept)+
    select('memberRole',tr('Role','Роль'),Object.keys(S.roles).filter(r=>r!=='Owner'),p.role)
  }
  $('#memberEmail').onchange=memberForm
  memberForm()
  on('saveMember',async()=>{
   if(!confirm(val('memberEmail')+' → '+val('memberDept')+' / '+val('memberRole')+'?'))return
   await request('member',{email:val('memberEmail'),dept:val('memberDept'),role:val('memberRole')})
   await refresh()
  })
 }
}

async function securityPage(view){
 const info=await request('security',{})
 if(!view.isConnected)return
 const owner=S.me.role==='Owner'
 const action=info.enabled?'factor-disable':'factor-start'
 view.innerHTML=panel(heading(tr('Two-step verification','Двухфакторный вход'))+
  '<p>'+tr('Authenticator app · ','Приложение-аутентификатор · ')+(info.enabled?tr('Enabled','Включено'):tr('Off','Выключено'))+'</p>'+
  input('confirmPass',tr('Current password','Текущий пароль'),'','password')+
  '<div id="factorKey"></div>'+input('code',tr('Current six-digit code if enabled','Текущий код из 6 цифр, если включено'),'','text',false)+
  row(btn('factorAction',info.enabled?tr('Disable 2FA','Отключить 2FA'):tr('Set up 2FA','Настроить 2FA'),true)+
  btn('newRecovery',info.recovery?tr('Replace reset key','Заменить ключ восстановления'):tr('Create password reset key','Создать ключ восстановления')))+
  '<div id="recoveryOutput"></div>')+
  panel(heading(tr('My sessions','Мои сеансы'))+info.sessions.map((r,i)=>'<div class="accessRow">'+
   esc((r.device||'')+' · '+tr('Expires ','До ')+new Date(r.expires*1000).toLocaleString(language))+
   (r.current?tr('This device','Этот сеанс'):btn('endSession'+i,tr('Sign out','Завершить')))+'</div>').join(''))+
  (owner?panel(heading(tr('Retention','Хранение данных'))+select('keepDays',tr('Chat and audit history · days, 0 keeps all','Чаты и журнал · дней, 0 хранит всё'),[0,30,90,365],S.retention||0)+
   btn('saveDays',tr('Apply','Применить'))):'')+
  panel(heading(tr('Security events · UTC','Журнал безопасности · UTC'))+info.events.map(e=>'<p>'+esc([e.created,e.actor,e.action,e.target].join(' · '))+'</p>').join(''))
 if(info.enabled&&S.requireMFA)$('#factorAction').disabled=true
 if(owner||S.me.role==='Administrator'){
  const names={mfa:tr('2FA required','Обязательная 2FA'),enrolled:tr('All active users enrolled','Все активные пользователи подключили 2FA'),https:'HTTPS',bootstrap:tr('Installation secret','Секрет установки'),encrypted:'SQLCipher',backups:tr('Backup path','Папка копий')}
  view.insertAdjacentHTML('afterbegin',panel(heading(tr('Deployment settings','Параметры развёртывания'))+
   Object.entries(info.checks).map(([k,v])=>'<p>'+(v?'✓ ':'○ ')+esc(names[k])+'</p>').join('')+
   check('mandatory',tr('Require 2FA for everyone','Обязательная 2FA для всех'),S.requireMFA===true)+
   btn('applyPolicy',tr('Apply policy','Применить политику'))))
  on('applyPolicy',async()=>{await request('mfa-policy',{enabled:$('#mandatory').checked});await refresh()})
 }
 const proof=()=>({password:val('confirmPass'),otp:val('code').trim()})
 on('factorAction',async()=>{
  const result=await request(action,proof())
  if(!result.secret)return securityPage(view)
  $('#factorKey').innerHTML='<p>'+tr('Enter this setup key in your authenticator. Confirm within 10 minutes.','Введите этот ключ в аутентификатор и подтвердите код в течение 10 минут.')+'</p><code>'+esc(result.secret)+'</code>'
  $('#factorAction').textContent=tr('Verify and enable','Подтвердить и включить')
  on('factorAction',async()=>{await request('factor-enable',proof());await securityPage(view)})
 })
 on('newRecovery',async()=>{
  if(info.recovery&&!confirm(tr('Invalidate the previous key?','Отозвать предыдущий ключ?')))return
  const result=await request('recovery-key',proof())
  $('#confirmPass').value=''
  $('#recoveryOutput').innerHTML='<p>'+tr('Save this one-time key now. A second factor is still required if enabled.','Сохраните одноразовый ключ сейчас. При включённой 2FA понадобится также код приложения.')+'</p><code>'+esc(result.key)+'</code>'
 })
 info.sessions.forEach((s,i)=>on('endSession'+i,async()=>{await request('sessions-end',{id:s.id});await securityPage(view)}))
 on('saveDays',async()=>{
  if(!confirm(tr('Older messages and events will be permanently deleted during maintenance. Apply?','Старые сообщения и события будут удалены безвозвратно при обслуживании. Применить?')))return
  await request('retention',{days:Number(val('keepDays'))})
  await refresh()
 })
}

function enrollment(){
 main.innerHTML=panel(heading(tr('Two-step verification required','Требуется двухфакторный вход'))+
 input('enrollPass',tr('Current password','Текущий пароль'),'','password')+
 btn('beginEnroll',tr('Get authenticator key','Получить ключ приложения'),true)+
 '<div id="enrollFields"></div>'+btn('signOut',tr('Sign out','Выйти')))
 on('signOut',async()=>{await request('logout',{});location.reload()})
 on('beginEnroll',async()=>{
  const {secret}=await request('factor-start',{password:val('enrollPass')})
  $('#enrollFields').innerHTML='<p>'+tr('Add this key to your authenticator within 10 minutes.','Добавьте ключ в аутентификатор в течение 10 минут.')+'</p><code>'+esc(secret)+'</code>'+
   input('enrollCode',tr('Six-digit code','Шестизначный код'))+btn('completeEnroll',tr('Confirm','Подтвердить'),true)
  on('completeEnroll',async()=>{
   await request('factor-enable',{password:val('enrollPass'),otp:val('enrollCode').trim()})
   await refresh()
  })
 })
}

function modelPolicies(){
 const subjects=[...S.departments.map(d=>['dept',d]),...S.people.map(p=>['email',p.email])]
 $('#routePolicies').innerHTML=panel(heading(tr('Model access and department budgets','Доступ к моделям и бюджеты отделов'))+
  '<p>'+tr('Both policies apply. Usage is charged to the initiating account’s department.','Применяются оба ограничения. Расходы относятся к отделу инициатора.')+'</p>'+
  select('ruleSubject',tr('Department or account','Отдел или сотрудник'),subjects.map(([k,v])=>(k==='dept'?'▣ ':'@ ')+v))+
  '<div id="ruleFields"></div>'+btn('saveRules',tr('Apply policy','Сохранить правила'),true))
 function show(){
  const [scope,subject]=subjects[$('#ruleSubject').selectedIndex]
  const rule=S.policies.find(p=>p.subject===subject&&p.scope===scope)
  const spend=S.spend.find(p=>p.dept===subject)
  $('#ruleFields').innerHTML=check('allModels',tr('Allow all current and future models','Разрешить все текущие и будущие модели'),rule?.routes==null)+
   '<div id="choices">'+S.allRoutes.map((r,i)=>check('allowModel'+i,r,!!rule?.routes?.includes(r))).join('')+'</div>'+
   (scope==='dept'?input('deptCap',tr('Monthly USD threshold · blank for none','Месячный порог USD · пусто для снятия'),rule?.cap??'','number',false)+
    '<small>'+esc(tr('This month ≈ $','За месяц ≈ $')+(spend?.total||0).toFixed(4)+tr(' · unpriced calls ',' · без цены ')+(spend?.unknown||0))+'</small>':'')
  $('#allModels').onchange=()=>{$('#choices').hidden=$('#allModels').checked}
  $('#allModels').onchange()
 }
 $('#ruleSubject').onchange=show
 show()
 on('saveRules',async()=>{
  const [scope,subject]=subjects[$('#ruleSubject').selectedIndex]
  if($('#deptCap')?.validity.badInput)throw Error('invalid')
  const routes=$('#allModels').checked?null:S.allRoutes.filter((r,i)=>$('#allowModel'+i).checked)
  await request('model-policy',{scope,subject,routes,cap:val('deptCap')})
  await refresh()
 })
}

function agentHub(view){
 const cards=[
  ['Sales Analyst','Аналитик продаж','Compare funnel stages and conversion by period. Flag missing denominators and propose one experiment.','Сравни этапы воронки и конверсию по периодам. Отметь недостающие данные и предложи эксперимент.'],
  ['Finance Assistant','Финансовый помощник','Reconcile totals by currency, show calculations and flag discrepancies. Ask before assuming rates.','Сверь суммы по валютам, покажи расчёты и расхождения. Уточни курсы.'],
  ['HR Assistant','Помощник HR','Build a first-week onboarding checklist from approved policies with owners and dates.','Составь план первой недели по утверждённым правилам с ответственными и сроками.'],
  ['Marketing Manager','Маркетолог','Draft a campaign brief with audience, channels, spending ceiling and measurable success criteria.','Подготовь план кампании с аудиторией, каналами, бюджетом и измеримыми целями.'],
  ['Document Assistant','Помощник по документам','Extract obligations, deadlines and exact supporting passages. Identify missing clauses.','Выдели обязательства, сроки и точные цитаты. Укажи недостающие пункты.'],
  ['Meeting Assistant','Секретарь встречи','Separate decisions, unresolved issues and tasks from meeting notes. Never invent assignees.','Раздели решения, открытые вопросы и задачи по протоколу. Не выдумывай исполнителей.'],
  ['Business Analyst','Бизнес-аналитик','Compare actuals with targets, cite source periods and distinguish hypotheses from observations.','Сопоставь факт и план, укажи источники и периоды, отдели гипотезы от наблюдений.'],
  ['Support Assistant','Помощник поддержки','Draft a customer response using approved material. Mark unsupported claims for human review.','Подготовь ответ клиенту по утверждённым материалам. Выдели непроверенные утверждения.']
 ]
 view.insertAdjacentHTML('afterbegin','<div class="hubCards">'+cards.map(([en,ru,a,b],i)=>'<article class="panel"><small>0'+(i+1)+'</small>'+heading(tr(en,ru))+'<p>'+esc(tr(a,b))+'</p>'+btn('copyAgent'+i,tr('Use template','Взять за основу'))+'</article>').join('')+'</div><div id="cloneBox"></div>')
 cards.forEach(([en,ru,a,b],i)=>on('copyAgent'+i,()=>{
  const box=$('#cloneBox')
  const targets=S.me.role==='Owner'?S.people.filter(p=>S.roles[p.role].includes('run')&&!S.suspended.includes(p.email)).map(p=>p.email):[S.me.email]
  box.innerHTML=panel(input('cloneName',tr('Name','Имя'),tr(en,ru))+area('cloneText',tr('Instructions','Инструкция'),tr(a,b))+
   select('cloneWho',tr('Personal copy for','Личная копия для'),targets,S.me.email)+
   select('cloneRoute',tr('Model','Модель'),catalog().map(r=>r.name))+
   btn('cloneSave',tr('Create personal copy','Создать личную копию'),true)+
   (perms('manage')?btn('cloneTeam',tr('Edit for department','Настроить для отдела')):''))
  box.scrollIntoView()
  const config=()=>({name:val('cloneName'),instruction:val('cloneText'),route:val('cloneRoute')})
  on('cloneTeam',()=>editor(config()))
  on('cloneSave',async()=>{
   const email=val('cloneWho')
   const mine=email===S.me.email
   const result=await request(mine?'personal':'issue-agent',{...config(),email})
   if(mine){activeAgent=result.id;page='desk'}
   await refresh()
   if(!mine)$('#cloneBox').innerHTML=panel(esc(tr('Agent added for ','Агент добавлен для ')+email))
  })
 }))
}
