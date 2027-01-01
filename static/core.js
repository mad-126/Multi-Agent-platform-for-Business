function costText(r){
 return (r.calls&&r.unknown===r.calls?'—':'$'+r.usd.toFixed(6).replace(/(\.\d{2})0+$/,'$1'))+
  (r.unknown?' · '+r.unknown+tr(' unpriced',' без цены'):'')
}

function dailyBrief(report){
 const d=report.daily
 const next=d.blocked?tr('Check assignments with suspended staff. Transfer open work or review submitted results.','Проверьте поручения заблокированных сотрудников. Передайте открытые задачи или проверьте сданную работу.'):
  d.review?tr('Review submitted work so the team can move forward.','Проверьте сданные результаты, чтобы команда могла продолжить работу.'):
  d.late?tr('Check overdue work with the assignees.','Уточните у исполнителей причины просрочек.'):
  d.reached?tr('Check paused agents and monthly spending.','Проверьте расходы и лимиты остановленных агентов.'):
  d.errors?tr('Check failed calls in AI Gateway.','Проверьте ошибки запросов в AI Gateway.'):''
 const flags=[[d.blocked,tr('Tasks with suspended assignees','Задачи заблокированных сотрудников')],
  [d.late,tr('Overdue','Просрочено')],[d.review,tr('Awaiting review','На проверке')],
  [d.reached,tr('Agent limits reached','Исчерпано лимитов агентов')],[d.errors,tr('AI errors today','Ошибки ИИ сегодня')]]
 return '<div class="dailyBrief"><div><small>YRVAL CORE　/　'+esc(report.today)+' UTC</small>'+
  heading(tr('Daily brief','Сводка за сегодня'))+
  '<p>'+tr('Accepted tasks','Принято поручений')+': <b>'+d.accepted+'</b> · '+
  tr('AI users','Пользователи ИИ')+': <b>'+d.users+'</b> · '+tr('Calls','Запросы')+': <b>'+d.calls+
  '</b> · '+tr('Estimated cost','Оценка затрат')+': <b>'+costText(d)+'</b></p>'+(next?'<p>'+next+'</p>':'')+'</div>'+
  '<div class="dailyFlags">'+flags.filter(([n])=>n).map(([n,label])=>'<span>'+label+' <b>'+n+'</b></span>').join('')+
  (flags.some(([n])=>n)?'':'<span>'+tr('No alerts','Нет предупреждений')+'</span>')+'</div></div>'
}

async function activityPage(view,days=1){
 const report=await request('activity',{days})
 if(!view.isConnected)return
 const {agents,people,legacy}=report
 const table=(headers,rows)=>'<div class="activityGrid"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(cells=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const headers=[tr('Calls','Запросы'),tr('Errors','Ошибки'),tr('Est. USD','Оценка, USD')]
 const usage=r=>[r.calls,r.errors,costText(r)]
 const person=p=>['<strong>'+esc(p.name)+'</strong> · '+esc(p.dept)+'<br><small>'+esc(p.email)+'</small>',...usage(p),
  p.active+' / '+p.late,esc(p.last||'—')]
 const agent=(a,i)=>{
  const title=a.actor?tr('Personal agent ','Личный агент ')+a.name:a.key==='core'?tr('Core & tools','Core и инструменты'):tr('Team · ','Команда · ')+a.name
  const spent=a.month.usd
  const progress=a.cap===null?'':(a.cap===0||spent>=a.cap?'<strong class="limitHit">'+tr('Paused','Остановлен')+'</strong>':
   '<progress aria-label="'+esc(title)+'" max="'+a.cap+'" value="'+spent+'"></progress>')
  return ['<strong>'+esc(title)+'</strong><br><small>'+esc(a.actor)+'</small>',...usage(a),costText(a.month)+progress,
   '<div class="limitForm"><input aria-label="'+esc(title)+' USD" placeholder="∞" id="cap'+i+'" type="number" step="any" min="0" max="1000000" value="'+(a.cap??'')+'">'+
   btn('saveCap'+i,tr('Save','Сохранить'))+'</div>']
 }
 view.innerHTML=dailyBrief(report)+'<div class="tools">'+[1,7,30].map(n=>btn('window'+n,n===1?tr('Today','Сегодня'):n+tr(' days',' дней'),n===days)).join('')+
  '<small>'+esc(report.since)+' → '+esc(report.today)+' UTC</small></div>'+
  panel(heading(tr('Employees','Сотрудники'))+table([tr('Employee','Сотрудник'),...headers,tr('Open / overdue now','Открыто / просрочено сейчас'),tr('Last AI call · UTC','Запрос · UTC')],people.map(person)))+
  panel(heading(tr('Agent spending','Расходы агентов'))+
   '<p>'+tr('Monthly USD threshold. Leave empty for unlimited, set 0 to pause. A call may exceed the remaining amount. Calls without prices are shown separately.',
   'Порог в USD на месяц. Пустое поле снимает ограничение, 0 останавливает вызовы. Последний запрос может превысить остаток. Вызовы без цены показаны отдельно.')+'</p>'+
   table([tr('Agent','Агент'),...headers,tr('Month to date','За текущий месяц'),tr('Limit · USD','Лимит · USD')],agents.map(agent))+
   (legacy.calls?'<p>'+tr('Earlier calls without an agent ID','Старые вызовы без номера агента')+' · '+legacy.calls+' · '+costText(legacy)+'</p>':'')+
   '<small>'+tr('Core includes coordination and workspace tools. Personal instructions and messages stay private.',
   'В Core включены координация и инструменты компании. Личные инструкции и сообщения скрыты.')+'</small>')
 for(const n of [1,7,30])on('window'+n,()=>activityPage(view,n))
 agents.forEach((a,i)=>on('saveCap'+i,async()=>{
  const el=$('#cap'+i)
  if(!el.reportValidity())return
  const cap=el.value
  if(cap===''&&a.cap!==null&&!confirm(tr('Remove the limit?','Снять ограничение?')))return
  await request('agent-limit',{unit:a.key,cap})
  await activityPage(view,days)
 }))
}

async function corePage(view){
 const {items,team,transfers}=await request('missions',{})
 if(!view.isConnected)return
 const owner=S.me.role==='Owner'
 const routes=catalog().filter(r=>Object.hasOwn(S.providers,r.provider))
 const state={assigned:tr('Assigned','Назначено'),working:tr('In progress','В работе'),review:tr('Awaiting review','На проверке'),returned:tr('Changes requested','На доработке'),accepted:tr('Accepted','Принято')}
 const counts=[
  [tr('Open tasks','Открыто'),items.filter(t=>t.state!=='accepted').length],
  [state.review,items.filter(t=>t.state==='review').length],
  [tr('Overdue','Просрочено'),items.filter(t=>t.late).length],
  [state.accepted,items.filter(t=>t.state==='accepted').length]]
 const groups=new Map()
 for(const t of items){
  if(!groups.has(t.mission))groups.set(t.mission,[])
  groups.get(t.mission).push(t)
 }
 const usage=owner?'<p class="coreUsage">'+tr('Company AI usage · all time','ИИ компании · за всё время')+
  '　'+S.totals.calls+tr(' calls',' вызовов')+' · '+S.totals.errors+tr(' errors',' ошибок')+
  ' · '+(S.totals.priced?'≈ $'+S.totals.usd.toFixed(4):tr('Cost unavailable','Стоимость неизвестна'))+
  (S.totals.calls>S.totals.priced?' ('+(S.totals.calls-S.totals.priced)+tr(' unpriced',' без оценки')+')':'')+'</p>':''
 const controls=btn('reloadCore',tr('Refresh','Обновить'))+(owner?btn('newGoal',tr('+ New goal','+ Новая цель'),true):'')
 view.innerHTML='<div class="tools">'+controls+'</div><div class="metrics">'+counts.map(([label,n],i)=>
  '<div class="metric coreCount c'+i+'">'+label+'<b>'+n+'</b></div>').join('')+'</div><div id="createGoal"></div>'+
  (owner&&routes.length?'<div class="coreModel">'+select('coreRoute',tr('Core model','Модель Core'),routes.map(r=>r.name))+'</div>':'')+
  usage+(owner?'<div id="daily"></div>':'')+'<div id="missions"></div>'
 if(owner){
  const report=await request('activity',{days:1})
  if(!view.isConnected)return
  $('#daily').innerHTML=dailyBrief(report)+btn('seeActivity',tr('Activity & budgets','Активность и лимиты'))
  on('seeActivity',()=>{page='activity';render()})
 }
 on('reloadCore',refresh)
 const pick=()=>routes.find(r=>r.name===val('coreRoute'))
 function approve(route,what){
  if(!route)throw Error('changed')
  return confirm(what+' → '+destination(route)+tr('? Charges may apply.','? Возможна оплата.'))
 }
 function newGoal(){
  const ref=crypto.randomUUID()
  const box=$('#createGoal')
  box.innerHTML=panel(heading(tr('Delegate a goal','Поставить цель'))+
   input('coreGoal',tr('Shared goal · visible to every participant','Общая цель · видна всем участникам'))+
   input('coreDue',tr('Due date · UTC','Срок · UTC'),'','date')+
   '<p>'+tr('Choose up to 12 participants. Each sees only their own task.','Выберите до 12 участников. Каждый увидит только своё поручение.')+'</p>'+
   '<div class="coreTeam">'+team.map((p,i)=>check('who'+i,p.name+' · '+p.dept+' · '+p.email,false)).join('')+'</div>'+
   (routes.length?btn('planGoal',tr('Draft tasks with Core','Предложить поручения с Core')):'')+
   '<div id="instructions"></div>'+row(btn('assignGoal',tr('Confirm & assign','Подтвердить и назначить'),true)+btn('cancelGoal',tr('Cancel','Отмена'))))
  const selected=()=>team.map((p,i)=>({...p,i})).filter(p=>$('#who'+p.i).checked)
  function fields(){
   const list=selected()
   $('#instructions').innerHTML=list.map(p=>area('part'+p.i,p.name+' · '+p.dept,val('part'+p.i))).join('')
  }
  team.forEach((_,i)=>$('#who'+i).onchange=fields)
  on('cancelGoal',()=>{box.innerHTML=''})
  function form(){
   const rows=selected().map(p=>({actor:p.email,task:val('part'+p.i).trim()}))
   const goal=val('coreGoal').trim(),due=val('coreDue')
   if(!goal||!due||!rows.length||rows.length>12)throw Error()
   return {goal,due,rows,ref,approved:true}
  }
  on('planGoal',async()=>{
   const data=form(),route=pick()
   if(!approve(route,tr('Send goal, deadline and departments to replace drafts','Отправить цель, срок и отделы для замены черновиков')))return
   const response=await request('plan',{...data,rows:data.rows.map(({actor})=>({actor})),model:route.name,route,lang:answerLang()})
   if(JSON.stringify(data)!==JSON.stringify(form()))throw Error('changed')
   selected().forEach((p,j)=>$('#part'+p.i).value=response.proposals[j])
  })
  on('assignGoal',async()=>{
   const data=form()
   if(data.rows.some(r=>!r.task))throw Error()
   await request('assign',data)
   await refresh()
  })
 }
 on('newGoal',newGoal)
 if(!items.length){
  if(owner)newGoal()
  else $('#missions').innerHTML=panel(tr('No tasks assigned yet.','Поручений пока нет.'))
 }
 const available=t=>team.filter(p=>!groups.get(t.mission).some(x=>x.actor===p.email))
 function card(t){
  const id=t.id, editable=t.actor===S.me.email&&!['review','accepted'].includes(t.state)
  const review=owner&&t.state==='review'
  const agents=S.personal.filter(a=>routes.some(r=>a.route===r.name))
  const actions=(editable?
   (t.state==='assigned'?btn('start'+id,tr('Start','Взять в работу')):'')+
   (agents.length?row(select('worker'+id,tr('My agent','Мой агент'),agents.map(a=>a.name))+btn('assist'+id,tr('Draft with agent','Черновик с агентом'))):'')+
   area('result'+id,tr('Result for owner','Результат для владельца'),t.result)+btn('submit'+id,tr('Send for review','На проверку'),true):'')+
   (review?input('note'+id,tr('Reason for revisions','Что доработать'),'','text',false)+row(btn('accept'+id,tr('Accept result','Принять результат'),true)+btn('return'+id,tr('Request changes','На доработку'))):'')
  const options=owner&&!['review','accepted'].includes(t.state)?available(t):[]
  const move=options.length?'<details><summary>'+tr('Reassign','Переназначить')+'</summary>'+
   row(select('to'+id,tr('New assignee','Новый исполнитель'),options.map(p=>p.email))+btn('move'+id,tr('Transfer','Передать')))+'</details>':''
  const log=owner?transfers.filter(x=>x.assignment===id).map(x=>'<small>'+esc(x.created)+' UTC · '+esc(x.previous)+' → '+esc(x.recipient)+'</small><br>'+
   (x.result?'<details><summary>'+tr('Previous submission','Прошлая сдача')+'</summary><p class="coreResult">'+esc(x.result)+'</p><p>'+esc(x.feedback)+'</p></details>':'')).join(''):''
  return '<article class="coreItem"><div class="coreLine"><b>#'+id+' · '+esc(t.name)+' · '+esc(t.dept)+'</b><span class="stage '+t.state+'">'+state[t.state]+'</span></div>'+
   '<p>'+esc(t.task)+'</p>'+(t.feedback?'<p class="coreNote">'+esc(t.feedback)+'</p>':'')+
   (t.result&&!editable?'<p class="coreResult">'+esc(t.result)+'</p>':'')+actions+move+log+'</article>'
 }
 for(const [mid,list] of groups){
  const first=list[0],done=list.filter(t=>t.state==='accepted').length
  const block=document.createElement('div')
  block.className='panel mission'
  block.innerHTML='<div class="coreLine"><small>'+tr('GOAL','ЦЕЛЬ')+' '+mid+'  ·  '+done+' / '+list.length+' '+tr('accepted','принято')+'</small><small class="'+(list.some(t=>t.late)?'late':'')+'">'+tr('Due ','До ')+esc(first.due)+'</small></div>'+
   heading(first.goal)+'<progress max="'+list.length+'" value="'+done+'"></progress>'+
   list.map(card).join('')+(owner&&routes.length?btn('brief'+mid,tr('Generate executive brief','Составить сводку'))+'<div class="coreBrief" id="summary'+mid+'"></div>':'')
  $('#missions').append(block)
  on('brief'+mid,async()=>{
   const route=pick()
   if(!approve(route,tr('Send this goal, tasks, statuses, feedback and results','Отправить цель, поручения, статусы, замечания и результаты')))return
   const res=await request('brief',{mission:mid,versions:list.map(t=>[t.id,t.revision]),model:route.name,route,approved:true,lang:answerLang()})
   $('#summary'+mid).textContent=res.text
  })
  for(const t of list){
   const id=t.id,revision=t.revision
   on('move'+id,async()=>{
    const actor=val('to'+id)
    if(!confirm(t.actor+' → '+actor+'\n'+tr('Share the goal and task? Only the owner retains the previous submission.',
      'Передать цель и поручение? Предыдущий результат останется только у владельца.')))return
    await request('transfer',{id,revision,actor})
    await refresh()
   })
   for(const [button,action] of [['start','working'],['submit','review'],['accept','accepted'],['return','returned']]){
    on(button+id,async()=>{
     const draft=val('result'+id)
     await request('advance',{id,revision,action,result:val('result'+id),feedback:val('note'+id)})
     if(action==='working'&&draft){
      const updated=await request('state')
      S=updated
      await corePage(view)
      if($('#result'+id))$('#result'+id).value=draft
     }else await refresh()
    })
   }
   on('assist'+id,async()=>{
    const agent=S.personal.find(a=>a.name===val('worker'+id))
    const route=routes.find(r=>r.name===agent.route)
    if(!approve(route,tr('Send instructions, goal, deadline, task and feedback to replace draft','Отправить инструкции, цель, срок, задачу и замечания для замены черновика')))return
    const box=$('#result'+id),previous=box.value
    const res=await request('assist',{id,revision,agent:agent.id,route,approved:true,lang:answerLang()})
    if(box.value===previous)box.value=res.text
   })
  }
 }
}
