async function corePage(view){
 const {items,team}=await request('missions',{})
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
  usage+'<div id="missions"></div>'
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
 function card(t){
  const id=t.id, editable=t.actor===S.me.email&&!['review','accepted'].includes(t.state)
  const review=owner&&t.state==='review'
  const agents=S.personal.filter(a=>routes.some(r=>a.route===r.name))
  const actions=(editable?
   (t.state==='assigned'?btn('start'+id,tr('Start','Взять в работу')):'')+
   (agents.length?row(select('worker'+id,tr('My agent','Мой агент'),agents.map(a=>a.name))+btn('assist'+id,tr('Draft with agent','Черновик с агентом'))):'')+
   area('result'+id,tr('Result for owner','Результат для владельца'),t.result)+btn('submit'+id,tr('Send for review','На проверку'),true):'')+
   (review?input('note'+id,tr('Reason for revisions','Что доработать'),'','text',false)+row(btn('accept'+id,tr('Accept result','Принять результат'),true)+btn('return'+id,tr('Request changes','На доработку'))):'')
  return '<article class="coreItem"><div class="coreLine"><b>#'+id+' · '+esc(t.name)+' · '+esc(t.dept)+'</b><span class="stage '+t.state+'">'+state[t.state]+'</span></div>'+
   '<p>'+esc(t.task)+'</p>'+(t.feedback?'<p class="coreNote">'+esc(t.feedback)+'</p>':'')+
   (t.result&&!editable?'<p class="coreResult">'+esc(t.result)+'</p>':'')+actions+'</article>'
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
