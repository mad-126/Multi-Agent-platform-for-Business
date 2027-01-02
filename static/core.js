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

function coreFacts(facts){
 return facts.length?'<ul class="coreFacts">'+facts.map(f=>'<li>'+esc('#'+f.id+' · '+f.period+' · '+f.branch+' · '+f.metric+' '+f.value+' '+f.unit+
  tr(' / target ',' / цель ')+f.target+' · '+f.source+' : '+f.line)+'</li>').join('')+'</ul>':''
}
function agentWork(t,editable){
 if(t.draft){
  return '<details class="corePacket"><summary>'+tr('Draft for review','Черновик для проверки')+' · '+esc(t.draft.agent)+'</summary>'+
   '<p>'+esc(t.draft.text)+'</p>'+coreFacts(t.draft.facts)+(editable?btn('useDraft'+t.id,tr('Copy to result','Вставить в результат')):'')+'</details>'
 }
 const p=t.packet
 if(!p)return ''
 if(p.error)return '<small>'+esc(p.agent)+' · '+(p.error==='localonly'?tr('Requires Ollama','Нужна Ollama'):tr('Model unavailable','Модель недоступна'))+'</small>'
 return '<div class="corePacket">'+check('dispatch'+t.id,tr('Prepare draft with ','Подготовить черновик · ')+p.agent+' → '+p.route.name,true)+
  '<details><summary>'+tr('Review input','Проверить данные')+'</summary><small>'+esc(destination(p.route))+'</small>'+
  '<p>'+esc(p.instruction)+'</p>'+coreFacts(p.facts)+'</details>'+
  (p.facts.length?check('facts'+t.id,tr('Include department metrics','Добавить показатели отдела')+' ('+p.facts.length+')',false):'')+'</div>'
}

function missionReport(list,state,summary){
 const accepted=list.filter(t=>t.state==='accepted'),pending=list.filter(t=>t.state!=='accepted')
 const lines=[list[0].goal,tr('Deadline','Срок')+': '+list[0].due+' UTC','',
  tr('Accepted evidence','Принятые результаты')+' · '+accepted.length+' / '+list.length]
 for(const t of accepted)lines.push('#'+t.id+' · '+t.dept+' · '+t.name+'\n'+t.task+'\n'+t.result+'\n')
 if(pending.length){
  lines.push(tr('Evidence still needed','Каких данных не хватает'))
  for(const t of pending)lines.push('#'+t.id+' · '+t.dept+' · '+t.name+' · '+state[t.state]+
   (t.late?tr(' · overdue',' · просрочено'):'')+'\n'+t.task)
 }
 lines.push('',pending.length?tr('Next: review submissions and follow up on open tasks.','Далее: проверьте сданную работу и уточните сроки открытых задач.'):
  tr('Next: measure business impact against the baseline.','Далее: сравните фактический эффект с исходными показателями.'))
 if(summary)lines.push('',tr('AI analysis · verify against the results','Анализ ИИ · сверьте с результатами')+' · '+summary.route,summary.text)
 return lines.join('\n')
}

function missionTools(mid,list,summary,hasModel){
 const runnable=list.filter(t=>t.packet&&!t.packet.error)
 return '<div class="coreActions">'+(runnable.length?btn('dispatchTeam'+mid,tr('Run selected agents','Запустить выбранных агентов'),true):'')+
  (hasModel&&list.some(t=>t.state==='accepted')?btn('brief'+mid,tr('Analyze with Core','Анализ с Core')):'')+
  btn('export'+mid,tr('Download report','Скачать отчёт'))+'</div>'+
  '<div role="status" id="progress'+mid+'"></div>'+
  '<details class="coreDigest" id="digest'+mid+'" '+(summary?'open':'')+'><summary>'+
  tr('Executive report','Управленческий отчёт')+(summary?' · '+esc(summary.created)+' UTC':'')+'</summary>'+
  '<div class="coreBrief" id="summary'+mid+'"></div></details>'
}

async function runDepartmentAgents(mid,list){
 const chosen=list.filter(t=>$('#dispatch'+t.id)?.checked).map(t=>({
  id:t.id,revision:t.revision,packet:t.packet,approved:true,includeFacts:!!$('#facts'+t.id)?.checked,lang:answerLang()}))
 if(!chosen.length)throw Error('invalid')
 if(!confirm(tr('Send each agent its instructions, shared goal, due date, own task, feedback and selected metrics? Each call may be billed. Drafts require human review.',
  'Передать каждому агенту его инструкции, общую цель, срок, своё задание, замечания и выбранные показатели? Каждый запрос может быть платным. Черновики потребуют проверки.')+
  '\n\n'+chosen.map(d=>'#'+d.id+' '+d.packet.agent+' → '+destination(d.packet.route)+' · KPI '+(d.includeFacts?d.packet.facts.length:0)).join('\n')))return
 const errors=[]
 for(const [i,d] of chosen.entries()){
  $('#progress'+mid).textContent=(i+1)+' / '+chosen.length+' · '+d.packet.agent
  try{await request('department-draft',d)}catch(e){
   errors.push({id:d.id,error:e})
   if(['credentials','budget','running'].includes(e.message))break
  }
 }
 await refresh()
 if(errors.length){
  failure(errors[0].error)
  alertBox.textContent+=' · '+errors.map(d=>'#'+d.id).join(', ')
 }
}

async function corePage(view){
 const {items,team,transfers,reports}=await request('missions',{})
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
  '<div class="metric coreCount c'+i+'">'+label+'<b>'+n+'</b></div>').join('')+'</div>'+
  (owner&&routes.length?'<div class="coreModel">'+select('coreRoute',tr('Core model','Модель Core'),routes.map(r=>r.name))+'</div>':'')+
  '<div id="createGoal"></div><div id="pulse"></div>'+usage+(owner?'<div id="daily"></div>':'')+'<div id="missions"></div>'
 if(owner){
  const report=await request('activity',{days:1})
  if(!view.isConnected)return
  $('#daily').innerHTML=dailyBrief(report)+btn('seeActivity',tr('Activity & budgets','Активность и лимиты'))
  on('seeActivity',()=>{page='activity';render()})
 }
 const leadership=owner||S.me.role==='Department Head'
 const brief=leadership?await request('briefing',{days:7}):null
 if(!view.isConnected)return
 if(leadership)showPulse(brief)
 on('reloadCore',refresh)
 const pick=()=>routes.find(r=>r.name===val('coreRoute'))
 function approve(route,what){
  if(!route)throw Error('changed')
  return confirm(what+' → '+destination(route)+tr('? Charges may apply.','? Возможна оплата.'))
 }
 function newGoal(){
  const ref=crypto.randomUUID()
  const box=$('#createGoal')
  box.innerHTML=panel('<div class="coreIntro"><small>YRVAL CORE　/　2.1</small>'+heading(tr('Turn a goal into a plan','От цели к плану'))+'</div>'+
   input('coreGoal',tr('Shared goal · visible to every participant','Общая цель · видна всем участникам'))+
   input('coreDue',tr('Due date · UTC','Срок · UTC'),'','date')+
   '<div class="coreActions">'+btn('suggestLocal',tr('Match locally','Подобрать локально'))+
   (routes.length?btn('suggestAI',tr('Plan with Core','Составить план с Core'),true):'')+'</div>'+
   '<p>'+tr('Review the plan before assigning. The shared goal is visible to everyone on this mission.','Проверьте план перед назначением. Все участники увидят общую цель.')+'</p>'+
   '<div id="rationale" role="status"></div><details id="manualTeam"><summary>'+tr('Edit team · up to 12 people','Выбрать команду · до 12 человек')+'</summary>'+
   '<div class="coreTeam">'+team.map((p,i)=>check('who'+i,p.name+' · '+p.dept+' · '+p.email,false)).join('')+'</div>'+
   (routes.length?btn('planGoal',tr('Draft for selected people','Задания выбранным сотрудникам')):'')+'</details>'+
   '<div id="instructions"></div>'+row(btn('assignGoal',tr('Confirm & assign','Подтвердить и назначить'),true)+btn('cancelGoal',tr('Cancel','Отмена'))))
  const selected=()=>team.map((p,i)=>({...p,i})).filter(p=>$('#who'+p.i).checked)
  function fields(){
   const list=selected()
   $('#instructions').innerHTML=list.map(p=>area('part'+p.i,p.name+' · '+p.dept,val('part'+p.i))).join('')
  }
  let baseline=''
  const goalKey=()=>JSON.stringify([val('coreGoal').trim(),val('coreDue')])
  team.forEach((_,i)=>$('#who'+i).onchange=()=>{fields();$('#rationale').innerHTML=''})
  async function recommend(mode){
   const goal=val('coreGoal').trim(),due=val('coreDue'),route=pick(),key=goalKey()
   if(!goal||!due)throw Error('invalid')
   if(selected().some(p=>val('part'+p.i))&&!confirm(tr('Replace this draft plan?','Заменить текущий план?')))return
   if(mode==='ai'&&!approve(route,tr('Send the goal, due date and department names','Передать цель, срок и названия отделов')))return
   const result=await request('recommend',{goal,due,lang:answerLang(),mode,...(mode==='ai'?{route,model:route.name,approved:true}:{})})
   if(key!==goalKey()||result.rows.some(r=>!team.some(p=>p.email===r.actor&&p.dept===r.dept)))throw Error('changed')
   baseline=key
   team.forEach((p,i)=>$('#who'+i).checked=result.rows.some(r=>r.actor===p.email))
   fields()
   result.rows.forEach(r=>$('#part'+team.findIndex(p=>p.email===r.actor)).value=r.task)
   $('#rationale').innerHTML=(mode==='local'&&!result.rows.some(r=>r.matched)?'<p>'+tr('No exact match. Check these fallback departments.','Совпадений нет. Проверьте запасные варианты отделов.')+'</p>':'')+
    '<div class="corePicks">'+result.rows.map(r=>'<div><b>'+esc(r.dept)+'</b><br>'+esc(r.actor)+'<br><small>'+
    (r.lead?tr('Department lead','Руководитель'):tr('By workload','По нагрузке'))+' · '+tr('Open: ','Открыто: ')+r.load+
    (r.agent?' · '+esc(r.agent):'')+'</small></div>').join('')+'</div>'
  }
  on('suggestLocal',()=>recommend('local'))
  on('suggestAI',()=>recommend('ai'))
  on('cancelGoal',()=>{box.innerHTML=''})
  function form(){
   const rows=selected().map(p=>({actor:p.email,dept:p.dept,task:val('part'+p.i).trim()}))
   const goal=val('coreGoal').trim(),due=val('coreDue')
   if(!goal||!due||!rows.length||rows.length>12)throw Error()
   return {goal,due,rows,ref,approved:true}
  }
  on('planGoal',async()=>{
   const data=form(),route=pick()
   if(!approve(route,tr('Send goal, deadline and departments to replace drafts','Отправить цель, срок и отделы для замены черновиков')))return
   const response=await request('plan',{...data,rows:data.rows.map(({actor})=>({actor})),model:route.name,route,lang:answerLang()})
   if(JSON.stringify(data)!==JSON.stringify(form()))throw Error('changed')
   baseline=goalKey()
   selected().forEach((p,j)=>$('#part'+p.i).value=response.proposals[j])
  })
  on('assignGoal',async()=>{
   const data=form()
   if(data.rows.some(r=>!r.task))throw Error()
   if(baseline&&baseline!==goalKey()&&!confirm(tr('Goal or deadline changed. Assign these tasks anyway?','Цель или срок изменились. Подтвердить прежние задания?')))return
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
   (t.result&&!editable?'<p class="coreResult">'+esc(t.result)+'</p>':'')+agentWork(t,editable)+actions+move+log+'</article>'
 }
 for(const [mid,list] of groups){
  const first=list[0],done=list.filter(t=>t.state==='accepted').length
  const block=document.createElement('div')
  block.className='panel mission'
  block.id='mission'+mid
  block.innerHTML='<div class="coreLine"><small>'+tr('GOAL','ЦЕЛЬ')+' '+mid+'  ·  '+done+' / '+list.length+' '+tr('accepted','принято')+'</small><small class="'+(list.some(t=>t.late)?'late':'')+'">'+tr('Due ','До ')+esc(first.due)+'</small></div>'+
   heading(first.goal)+'<progress max="'+list.length+'" value="'+done+'"></progress>'+
   list.map(card).join('')+(owner?missionTools(mid,list,reports[mid],routes.length):'')
  $('#missions').append(block)
  if(owner){
   block.insertAdjacentHTML('beforeend',row(btn('repeat'+mid,tr('Repeat goal','Повторить цель'))+
    (brief.latest.length?btn('measure'+mid,tr('Check outcome','Проверить эффект')):''))+'<div id="point'+mid+'"></div>')
   on('repeat'+mid,()=>{
    newGoal()
    $('#coreGoal').value=first.goal
    for(const t of list){
     const i=team.findIndex(p=>p.email===t.actor&&p.dept===t.dept)
     if(i<0)continue
     $('#who'+i).checked=true
     $('#who'+i).onchange()
     $('#part'+i).value=t.task
    }
    $('#manualTeam').open=true
    $('#coreDue').focus()
   })
   checkpointForm(mid,brief)
  }
  const updateReport=()=>{$('#summary'+mid).textContent=missionReport(list,state,reports[mid])}
  if(owner)updateReport()
  on('dispatchTeam'+mid,()=>runDepartmentAgents(mid,list))
  on('export'+mid,()=>{
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([missionReport(list,state,reports[mid])],{type:'text/plain;charset=utf-8'}))
   link.download='YRVAL-Core-'+mid+'.txt'
   link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  })
  on('brief'+mid,async()=>{
   const route=pick()
   if(!approve(route,tr('Send the goal and accepted results with department names and task IDs','Передать цель и принятые результаты с отделами и номерами поручений')))return
   const res=await request('brief',{mission:mid,versions:list.map(t=>[t.id,t.revision]),model:route.name,route,approved:true,lang:answerLang()})
   reports[mid]={text:res.text,route:route.name}
   updateReport()
   $('#digest'+mid).open=true
   $('#digest'+mid+' summary').textContent=tr('Executive report · updated','Управленческий отчёт · обновлён')
  })
  for(const t of list){
   const id=t.id,revision=t.revision
   if(owner&&['assigned','working','returned'].includes(t.state)){
    block.querySelectorAll('article.coreItem')[list.indexOf(t)].insertAdjacentHTML('beforeend',btn('nudge'+id,tr('Send reminder','Напомнить')))
    on('nudge'+id,async()=>{
     await request('remind',{id,revision})
     $('#nudge'+id).textContent=tr('Reminder sent','Напоминание отправлено')
    })
   }
   on('useDraft'+id,()=>{
    if(!val('result'+id)||confirm(tr('Replace your current text?','Заменить текущий текст?')))$('#result'+id).value=t.draft.text
   })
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

function metricLine(p){
 return [p.department,p.branch,p.metric,p.period,(p.value??'—')+' '+p.unit,p.goal==='up'?'≥':'≤',p.target??'—',p.source+' #'+p.line].join(' · ')
}
function showPulse(report){
 const {since,today,tasks,usage,latest}=report
 const flags=latest.filter(p=>p.status==='miss')
 const accepted=tasks.filter(t=>t.state==='accepted')
 const states={assigned:tr('Assigned','Назначено'),working:tr('In progress','В работе'),accepted:tr('Accepted','Принято'),review:tr('Review','Проверка'),returned:tr('Returned','Возврат')}
 $('#pulse').innerHTML=panel('<small>CORE 2.1　/　'+esc(since)+' → '+esc(today)+' UTC</small>'+
  heading(tr('Team brief','Сводка команды'))+
  row(btn('todayPulse',tr('Today','Сегодня'),today===since)+btn('weekPulse',tr('7 days','7 дней'),today!==since))+
  (usage?'<p>'+esc(tr('AI users','Пользователи ИИ')+' '+usage.users+' · '+tr('Calls','Запросы')+' '+usage.calls+' · '+costText(usage))+'</p>':'')+
  '<details><summary>'+tr('Accepted during period','Принято за период')+' · '+accepted.length+'　/　'+tr('Open now','Открыто сейчас')+' · '+(tasks.length-accepted.length)+'</summary>'+
  tasks.map(t=>'<p>'+(usage?'<a href="#mission'+t.mission+'">':'')+esc('#'+t.id+' · '+t.name+' · '+states[t.state]+' · '+t.due)+(usage?'</a>':'')+'</p>').join('')+'</details>'+
  '<details><summary>'+tr('Latest metrics outside target','Последние показатели вне цели')+' · '+flags.length+'</summary>'+
  flags.map(p=>'<p>'+esc(metricLine(p))+'</p>').join('')+'</details>')
 const box=$('#pulse')
 for(const [id,days] of [['todayPulse',1],['weekPulse',7]])on(id,async()=>{
  const next=await request('briefing',{days})
  if(box.isConnected)showPulse(next)
 })
}
function checkpointForm(mid,report){
 const box=$('#point'+mid)
 const point=report.outcomes.find(p=>p.mission===mid)
 const labels={unknown:tr('No measurement','Нет замера'),met:tr('Target met','Цель достигнута'),miss:tr('Below target','Цель не достигнута')}
 if(point)box.innerHTML=heading(labels[point.status]+' · '+point.review)+'<p>'+esc(metricLine(point.base))+'</p>'+
  (point.follow?'<p>'+esc(tr('Actual','Факт')+' · '+(point.follow.value??'—')+' '+point.follow.unit+' · '+point.follow.source+' #'+point.follow.line)+'</p>':'')
 on('measure'+mid,()=>{
  box.innerHTML=select('base'+mid,tr('Baseline and original target','Базовый замер и исходная цель'),report.latest.map(metricLine))+
   input('reviewOn'+mid,tr('Next measurement date','Дата следующего замера'),'','date')+
   btn('savePoint'+mid,tr('Save checkpoint','Сохранить проверку'))
  on('savePoint'+mid,async()=>{
   const base=report.latest[$('#base'+mid).selectedIndex]
   if(point&&!confirm(tr('Replace this checkpoint?','Заменить контрольную точку?')))return
   await request('checkpoint',{mission:mid,id:base.id,review:val('reviewOn'+mid)})
   await refresh()
  })
 })
}
