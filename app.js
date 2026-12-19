'use strict';
const S=Subscriptions,$=id=>document.getElementById(id),KEY='oplaty.records.v1',PREF='oplaty.preferences.v1';
const DEFAULT_REMINDER_TIME='10:00';
const moscowClock=new Intl.DateTimeFormat('en-CA',{
  timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
const validReminderTime=value=>typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
let records=[],preferences={reminders:[7,1,0],time:DEFAULT_REMINDER_TIME},filter='active',pending=null,storageAvailable=true;
const periodLabels={0:'Разовая оплата',1:'Каждый месяц',3:'Раз в 3 месяца',6:'Раз в 6 месяцев',12:'Каждый год'};
const periodSuffix={0:'один раз',1:'в месяц',3:'за 3 месяца',6:'за 6 месяцев',12:'в год'};
const preset=[0,1,3,7];
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(a,c)=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:c,maximumFractionDigits:2}).format(a);
const dateLabel=d=>S.parse(d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,5000)}
function showStorageError(message){
  $('storageMessage').textContent=message;
  if(!$('storageError').open)$('storageError').showModal();
}
function load(){try{const value=JSON.parse(localStorage.getItem(KEY)||'[]');if(!Array.isArray(value)||!value.every(S.validate))throw Error('invalid');records=value;const p=JSON.parse(localStorage.getItem(PREF)||'null');if(p&&Array.isArray(p.reminders)&&p.reminders.every(n=>Number.isInteger(n)&&n>=0&&n<=365))preferences={reminders:p.reminders,time:validReminderTime(p.time)?p.time:DEFAULT_REMINDER_TIME};}catch(e){storageAvailable=false;showStorageError('Не удалось прочитать сохранённые данные. Сохранение заблокировано, чтобы не перезаписать их.');}}
function save(next){
  if(!storageAvailable){
    showStorageError('Хранилище недоступно. Изменения не сохранены.');
    return false;
  }
  try {
    localStorage.setItem(KEY,JSON.stringify(next));
  } catch {
    showStorageError('Изменения не сохранены. Проверьте доступ к хранилищу браузера и свободное место.');
    return false;
  }
  records=next;
  render();
  return true;
}
function totals(items){const values={};items.forEach(x=>values[x.currency]=(values[x.currency]||0)+x.amount);return Object.entries(values).sort(([a],[b])=>a.localeCompare(b)).map(([c,a])=>money(a,c)).join(' + ')||'Нет оплат';}
function reminderOptions(container,selected){const options=[...new Set([...preset,...selected])].sort((a,b)=>b-a);$(container).innerHTML=options.map(n=>`<label class="reminder-chip"><input type="checkbox" value="${n}" ${selected.includes(n)?'checked':''}>${n===0?'В день оплаты':`За ${n} дн.`}</label>`).join('');}
function selectedReminders(container,custom){const values=[...$(container).querySelectorAll('input:checked')].map(el=>Number(el.value));if($(custom).value!=='')values.push(Number($(custom).value));return [...new Set(values)].sort((a,b)=>b-a)}
function updatePaymentFields(){
  const isPass=$('paymentType').value==='lessons';
  $('calendarFields').hidden=isPass;
  $('date').disabled=isPass;
  $('calendarReminders').hidden=$('calendarReminders').disabled=isPass;
  $('lessonFields').hidden=!isPass;
  $('lessonMonthlyField').hidden=$('lessonMonthly').disabled=!isPass;
  const total=$('lessonTotal');
  total.disabled=$('lessonThreshold').disabled=!isPass;
  total.min=String(Math.max(1,records.find(x=>x.id===$('itemId').value)?.lessons?.used ?? 0));
  $('lessonThreshold').max=total.value;
}
function openEditor(id){const item=records.find(x=>x.id===id);$('editForm').reset();$('itemId').value=item?.id||'';$('paymentType').value=item?.lessons?'lessons':'calendar';$('paymentType').disabled=Boolean(item);$('lessonTotal').value=item?.lessons?.total??8;
  $('lessonThreshold').value=item?.lessons?.threshold??7;
  const monthlyAmount=item?.lessons?.monthlyAmount;
  const monthlyField=$('lessonMonthly');
  monthlyField.value=monthlyAmount===undefined?'':String(monthlyAmount).replace('.',',');
  monthlyField.dataset.previousValue=monthlyField.value;
  // Allow an already saved fractional amount to remain unchanged.
  monthlyField.pattern=monthlyField.value.includes(',')
    ? `[0-9]{1,12}|${monthlyField.value}` : '[0-9]{1,12}';
  updatePaymentFields();$('dialogTitle').textContent=item?'Изменить оплату':'Новая оплата';$('name').value=item?.name||'';$('amount').value=item?.amount??'';$('currency').value=item?.currency||'RUB';$('date').value=item?.date||S.today();$('period').value=item?.period??1;$('note').value=item?.note||'';$('active').checked=item?.active??true;reminderOptions('itemReminders',item?.reminders||preferences.reminders);$('editor').showModal();$('name').focus()}
function ask(title,message,action,label='Подтвердить'){$('confirmTitle').textContent=title;$('confirmText').textContent=message;$('confirmYes').textContent=label;pending=action;$('confirmDialog').showModal();$('confirmNo').focus()}
function dueLabel(x){const diff=S.days(S.today(),x.date);if(!x.active)return '<span class="status off">Отключена</span>';if(diff<0)return `<span class="due late">Просрочено: ${-diff} дн.</span>`;if(diff===0)return '<span class="due">Сегодня</span>';if(diff<=7)return `<span class="due">Через ${diff} дн.</span>`;return `<span class="muted">Через ${diff} дн.</span>`}
function moscowDateTime(now=new Date()){
  const parts=Object.fromEntries(moscowClock.formatToParts(now).map(({type,value})=>[type,value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}
function reminderLabel(item, now){
  if(!item.active)return 'Напоминания отключены';
  if(!item.reminders.length)return 'Без напоминаний';

  const next=S.reminderDates(item,now.date).find(reminder=>
    reminder.date>now.date || preferences.time>=now.time
  );
  const status=next ? `Ближайшее напоминание: ${dateLabel(next.date)} в ${preferences.time} МСК` : 'Будущих напоминаний по этой оплате нет';
  return status+' · каналы не подключены';
}
function lessonReminder(lessons){
  return lessons.used===lessons.total
    ? 'Занятия закончились. Пора продлить абонемент.'
    : `Осталось занятий: ${lessons.total-lessons.used}. Пора продлить абонемент.`;
}
function lessonCard(item){
  const {used,total,threshold}=item.lessons;
  const id=escape(item.id);
  const atThreshold=item.active && used>=threshold;
  return `<div class="card-date"><div class="lesson-progress">Использовано ${used} из ${total}
    <progress max="${total}" value="${used}" aria-label="Использовано занятий"></progress></div>
    <span class="muted">Осталось ${total-used}</span></div>
    <p class="${atThreshold?'due lesson-warning':'card-reminders'}">${!item.active?'Напоминание отключено':atThreshold?lessonReminder(item.lessons):`Напомнить после занятия №${threshold}`}</p>
    ${item.active || used>0?`<div class="lesson-actions">
      ${item.active && used<total?`<button class="primary" data-action="attend" data-id="${id}">Отметить занятие</button>`:''}
      ${used>0?`<button class="text-button" data-action="undo-lesson" data-id="${id}">Отменить отметку</button>`:''}
      ${item.active && used>0?`<button class="text-button" data-action="renew-pass" data-id="${id}">Новый абонемент</button>`:''}
    </div>`:''}`;
}
function renderCards(){const now=moscowDateTime();const query=$('search').value.trim().toLocaleLowerCase('ru-RU');const visible=records.filter(x=>(filter==='all'||(filter==='active'?x.active:!x.active))&&`${x.name} ${x.note||''}`.toLocaleLowerCase('ru-RU').includes(query)).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||a.name.localeCompare(b.name));
  $('cards').innerHTML=visible.length?visible.map(x=>`<article class="subscription"><div class="card-top"><div class="avatar" aria-hidden="true">${escape(x.name.charAt(0).toUpperCase())}</div><div class="card-title"><h2>${escape(x.name)}</h2><span>${x.lessons?'Абонемент на занятия':periodLabels[x.period]}</span></div><button class="text-button" data-action="edit" data-id="${escape(x.id)}" aria-label="Изменить ${escape(x.name)}">Изменить</button></div><div class="card-price">${money(x.amount,x.currency)}<small>${x.lessons?'за абонемент':periodSuffix[x.period]}</small></div>${x.lessons?lessonCard(x):`<div class="card-date"><span>${dateLabel(x.date)}</span>${dueLabel(x)}</div><p class="card-reminders">${reminderLabel(x,now)}</p>`}${x.note?`<p class="card-note">${escape(x.note)}</p>`:''}${x.lessons?.monthlyAmount!==undefined
    ?`<p class="card-reminders">В среднем, цена в месяц · ${money(x.lessons.monthlyAmount,x.currency)}</p>`:''}<div class="card-actions">${x.active&&!x.lessons?`<button class="text-button" data-action="pay" data-id="${escape(x.id)}">Отметить оплату</button>`:''}<button class="text-button" data-action="toggle" data-id="${escape(x.id)}">${x.active?'Отключить':'Включить'}</button><button class="text-button danger" data-action="delete" data-id="${escape(x.id)}">Удалить</button></div></article>`).join(''):`<div class="empty"><div class="empty-icon" aria-hidden="true">◷</div><h2>${records.length?'Здесь пока пусто':'Первая оплата — начало порядка'}</h2><p>${records.length?'Подходящих подписок нет. Измените поиск или статус.':'Добавьте подписки, интернет, страховку и другие регулярные оплаты. Ближайшие даты и суммы появятся здесь.'}</p>${!records.length?'<button class="primary" data-action="add">＋ Добавить первую оплату</button>':''}</div>`;
}
function render(){const active=records.filter(x=>x.active),today=S.today(),end=S.iso(new Date(S.parse(today).getFullYear(),S.parse(today).getMonth(),S.parse(today).getDate()+29,12));const upcoming=active.flatMap(x=>S.occurrences(x,today,end).map(date=>({...x,date})));$('navCount').textContent=records.length;$('activeCount').textContent=active.length;$('total30').textContent=upcoming.length?totals(upcoming):'0 ₽';$('totalCaption').textContent=upcoming.length?`Запланировано платежей: ${upcoming.length}`:'Нет запланированных оплат';const next=active.filter(x=>!x.lessons).sort((a,b)=>a.date.localeCompare(b.date))[0];$('nextName').textContent=next?.name||'Пока нет';$('nextDate').textContent=next?`${dateLabel(next.date)} · ${money(next.amount,next.currency)}${next.date<today?' · просрочено':''}`:'Добавьте первую подписку';renderCards();renderPlan();}
function renderPlan(){const today=S.today(),base=S.parse(today);const overdue=records.filter(x=>x.active&&!x.lessons&&x.date<today);$('overdue').innerHTML=overdue.length?`<div class="overdue-box"><strong>Есть просроченные оплаты: ${overdue.length}</strong><br>${overdue.map(x=>`${escape(x.name)} — ${dateLabel(x.date)}, ${money(x.amount,x.currency)}`).join('<br>')}<br>Проверьте даты и отметьте уже оплаченные платежи в списке.</div>`:'';
  const yearPayments=[],html=[];for(let i=0;i<12;i++){const first=new Date(base.getFullYear(),base.getMonth()+i,1,12),last=new Date(base.getFullYear(),base.getMonth()+i+1,0,12);const start=i===0?today:S.iso(first),end=S.iso(last);const payments=records.flatMap(x=>S.occurrences(x,start,end).map(date=>({...x,date}))).sort((a,b)=>a.date.localeCompare(b.date));yearPayments.push(...payments);html.push(`<article class="month"><h2>${first.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</h2><div class="month-total">${totals(payments)}</div>${i===0?'<p class="hint">С сегодняшнего дня до конца месяца</p>':''}${payments.length?payments.map(x=>`<div class="plan-row"><span><small>${S.parse(x.date).getDate()}</small>${escape(x.name)}</span><b>${money(x.amount,x.currency)}</b></div>`).join(''):'<p class="muted">Платежей не запланировано</p>'}</article>`)}$('months').innerHTML=html.join('');renderStatistics(yearPayments, today, S.iso(new Date(base.getFullYear(), base.getMonth()+12, 0, 12)));
}
const shareFormat = new Intl.NumberFormat('ru-RU', {style:'percent', maximumFractionDigits:1});
function renderStatistics(payments, start, end) {
  const currencies = new Map();
  const passEstimates = records
    .filter(item => item.active && item.lessons?.monthlyAmount !== undefined)
    .map(({id, name, currency, lessons}) => ({id, name, currency, amount: lessons.monthlyAmount * 12}));
  for (const payment of [...payments, ...passEstimates]) {
    if (!currencies.has(payment.currency)) currencies.set(payment.currency, new Map());
    const subscriptions = currencies.get(payment.currency);
    const previous = subscriptions.get(payment.id);
    subscriptions.set(payment.id, {name: payment.name, total: (previous?.total ?? 0) + payment.amount});
  }

  const averages = [], annual = [], charts = [];
  for (const [currency, subscriptions] of [...currencies].sort(([a], [b]) => a.localeCompare(b))) {
    const entries = [...subscriptions.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    const total = entries.reduce((sum, item) => sum + item.total, 0);
    averages.push(`<div class="summary-amount">${money(total / 12, currency)}</div>`);
    annual.push(`<div class="summary-amount">${money(total, currency)}</div>`);

    const sectors = [];
    let runningTotal = 0;
    const legend = entries.map(({name, total: amount}, index) => {
      const color = `hsl(${Math.round(index * 137.508) % 360} 52% ${index % 2 ? 46 : 36}%)`;
      const share = total > 0 ? amount / total : 0;
      if (amount > 0) {
        const from = runningTotal / total * 100;
        runningTotal += amount;
        const to = Math.min(100, runningTotal / total * 100);
        sectors.push(`${color} ${from}% ${to}%`);
      }
      const percent = share > 0 && share < 0.0005 ? '<0,1 %' : shareFormat.format(share);
      return `<li><span class="pie-key" style="background:${color}" aria-hidden="true"></span><span>${escape(name)}</span><span class="pie-value">${money(amount / 12, currency)}<b>${escape(percent)}</b></span></li>`;
    }).join('');
    const pie = sectors.length
      ? `<div class="spending-pie" style="background:conic-gradient(${sectors.join(',')}, transparent 100%)" aria-hidden="true"></div>`
      : '<p>Все платежи в этой валюте на нулевую сумму.</p>';
    charts.push(`<article class="plan-summary"><h2>Доли подписок · ${currency}</h2><div class="pie-layout">${pie}<ul class="pie-legend">${legend}</ul></div></article>`);
  }

  const zero = '<div class="summary-amount">0 ₽</div>';
  const range = `С ${dateLabel(start)} по ${dateLabel(end)}.`;
  $('planAverage').innerHTML = '<h2>В среднем за месяц</h2>' + (averages.join('') || zero) +
    `<p>${range} Сумма за показанные 12 месяцев, делённая на 12.${passEstimates.length
      ? ' Включены оценки по абонементам с заполненной суммой за месяц.' : ''}</p>`;
  $('spendingCharts').innerHTML = charts.join('') || '<p class="muted">За этот период платежей нет.</p>';
  $('planYear').innerHTML = '<h2>Всего за год</h2>' + (annual.join('') || zero);
}
function view(name){for(const key of ['list','plan','settings','stats'])$(key+'View').hidden=key!==name;document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===name));if(name==='settings'){reminderOptions('defaultReminders',preferences.reminders);$('defaultCustom').value='';$('reminderTime').value=preferences.time}if(name==='list')renderCards();window.scrollTo(0,0)}
$('today').textContent=new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
$('add').onclick=()=>openEditor();$('closeEditor').onclick=$('cancelEditor').onclick=()=>$('editor').close();$('openSettings').onclick=()=>view('settings');document.querySelectorAll('[data-view]').forEach(x=>x.onclick=()=>view(x.dataset.view));document.querySelectorAll('[data-filter]').forEach(x=>x.onclick=()=>{filter=x.dataset.filter;document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b===x));renderCards()});$('search').oninput=renderCards;
$('lessonMonthly').onfocus=event=>{
  const field=event.currentTarget;
  if(field.value.includes(','))field.select();
};
$('lessonMonthly').oninput=event=>{
  const field=event.currentTarget;
  if(!/^[0-9]{0,12}$/.test(field.value)){
    const caret=Math.max(0,field.selectionStart-(event.data?.length??0));
    field.value=field.dataset.previousValue;
    field.setSelectionRange(caret,caret);
    return;
  }
  field.dataset.previousValue=field.value;
  field.pattern='[0-9]{1,12}';
};
$('paymentType').onchange=updatePaymentFields;
$('lessonTotal').oninput=updatePaymentFields;
for(const button of $('lessonFields').querySelectorAll('[data-step]')){
  button.onclick=()=>{
    const input=$(button.dataset.field);
    if(button.dataset.step==='1')input.stepUp();
    else input.stepDown();
    if(input.id==='lessonTotal'){
      const threshold=$('lessonThreshold');
      if(threshold.valueAsNumber>input.valueAsNumber)threshold.value=input.value;
      updatePaymentFields();
    }
  };
}
$('editForm').onsubmit=e=>{
  e.preventDefault();
  const id=$('itemId').value;
  const old=records.find(x=>x.id===id);
  const item={id:id||crypto.randomUUID(),name:$('name').value.trim(),amount:Number($('amount').value),
    currency:$('currency').value,note:$('note').value.trim(),active:$('active').checked};
  if($('paymentType').value==='lessons'){
    item.lessons={total:Number($('lessonTotal').value),used:old?.lessons?.used??0,
      threshold:Number($('lessonThreshold').value)};
    const monthly=$('lessonMonthly').value;
    if(monthly!=='')item.lessons.monthlyAmount=Number(monthly.replace(',','.'));
  }else{
    const date=$('date').value;
    Object.assign(item,{date,period:Number($('period').value),
      anchor:old?.date===date?old.anchor:S.parse(date).getDate(),
      reminders:selectedReminders('itemReminders','itemCustom')});
  }
  if(!S.validate(item)){toast('Проверьте название, сумму и настройки оплаты.');return}
  const next=id?records.map(x=>x.id===id?item:x):[...records,item];
  if(save(next)){$('editor').close();toast('Оплата сохранена')}
};
$('saveSettings').onclick=()=>{
  const custom=$('defaultCustom');
  const time=$('reminderTime');
  if(!custom.reportValidity() || !time.reportValidity())return;
  if(!validReminderTime(time.value)){toast('Укажите время в формате ЧЧ:ММ.');return;}
  if(!storageAvailable){showStorageError('Хранилище недоступно. Настройки не сохранены.');return;}
  const next={reminders:selectedReminders('defaultReminders','defaultCustom'),time:time.value};
  try {
    localStorage.setItem(PREF,JSON.stringify(next));
  } catch(e) {
    showStorageError('Не удалось сохранить настройки в браузере.');
    return;
  }
  preferences=next;
  reminderOptions('defaultReminders',next.reminders);
  custom.value='';
  renderCards();
  toast('Настройки напоминаний сохранены');
};
function changeLessonCount(item, delta){
  const current=records.find(x=>x.id===item.id);
  if(!current?.lessons || (delta>=0 && !current.active))return;
  const lessons={...current.lessons, used:delta===0?0:current.lessons.used+delta};
  const updated={...current,lessons};
  if(!S.validate(updated) || !save(records.map(x=>x.id===current.id?updated:x)))return;
  if(delta===1 && lessons.used===lessons.threshold){
    toast(`${current.name}. ${lessonReminder(lessons)}`);
  }else{
    toast(delta===0?'Начат новый абонемент':delta===1?'Занятие отмечено':'Отметка отменена');
  }
}
$('cards').onclick=e=>{const button=e.target.closest('[data-action]');if(!button)return;const {action,id}=button.dataset;if(action==='add'){openEditor();return}const item=records.find(x=>x.id===id);if(!item)return;if(action==='edit'){openEditor(id);return}if(action==='attend'){changeLessonCount(item,1);return}
  if(action==='undo-lesson'){changeLessonCount(item,-1);return}
  if(action==='renew-pass'){
    ask('Начать новый абонемент?',`«${item.name}». Счётчик занятий начнётся с нуля.`,
      ()=>changeLessonCount(item,0),'Начать');
    return;
  }
  if(action==='delete'){ask('Удалить оплату?',`«${item.name}», ${money(item.amount,item.currency)}, ${item.lessons?'абонемент на занятия':'дата '+dateLabel(item.date)}. Запись будет удалена из списка.`,()=>{if(save(records.filter(x=>x.id!==id)))toast('Оплата удалена')},'Удалить');return}if(action==='toggle'){ask(item.active?'Отключить подписку?':'Включить подписку?',`«${item.name}». ${item.lessons?(item.active?'Счётчик сохранится, отметки и напоминание будут отключены.':'Снова можно отмечать занятия и видеть напоминание.'):(item.active?'Она останется в списке, но не будет учитываться в будущих расходах.':'Она снова будет учитываться в плане платежей.')}`,()=>{if(save(records.map(x=>x.id===id?{...x,active:!x.active}:x)))toast(item.active?'Подписка отключена':'Подписка включена')});return}if(action==='pay'){const nextDate=S.advance(item.date,item.period,item.anchor);if(nextDate&&nextDate>'2100-12-31'){toast('Следующая дата выходит за поддерживаемый диапазон. Измените её вручную.');return}ask('Подтвердить оплату?',`«${item.name}» — ${money(item.amount,item.currency)} за ${dateLabel(item.date)}. ${nextDate?'Следующая дата: '+dateLabel(nextDate)+'.':'Разовая оплата будет отключена.'}`,()=>{if(save(records.map(x=>x.id===id?{...x,...(nextDate?{date:nextDate}:{active:false})}:x)))toast(nextDate ? `Оплата отмечена. Следующая оплата — ${dateLabel(nextDate)}` : 'Разовая оплата отмечена')},'Оплачено')}};
$('confirmNo').onclick=()=>{$('confirmDialog').close();pending=null};$('confirmYes').onclick=()=>{const action=pending;pending=null;$('confirmDialog').close();action?.()};$('confirmDialog').addEventListener('cancel',()=>pending=null);
$('exportState').onclick=()=>{
  load();
  if(!storageAvailable)return;
  const content=JSON.stringify({records,preferences},null,2);
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='oplaty-backup.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
window.addEventListener('storage',event=>{if(event.key===KEY||event.key===PREF){load();render()}});
load();render();
