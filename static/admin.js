function structurePage(view){
 const departments=S.units, members=S.people.filter(p=>p.role!=='Owner')
 const none=tr('— None —','— Нет —')
 function branch(parent){
  return departments.filter(d=>d.parent===parent).map(d=>'<li><b>'+esc(d.name)+'</b> · '+
   S.people.filter(p=>p.dept===d.name).length+(d.local_only?' · Ollama':'')+
   '<br><small>'+esc(d.lead||tr('No lead assigned','Руководитель не назначен'))+'</small><ul>'+branch(d.name)+'</ul></li>').join('')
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
  const names={https:'HTTPS',bootstrap:tr('Installation secret','Секрет установки'),encrypted:'SQLCipher',backups:tr('Backup path','Папка копий')}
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
