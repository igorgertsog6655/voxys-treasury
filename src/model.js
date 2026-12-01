import {isTeamColor} from './team-colors.js?v=1';
export const STATUSES = ['Бэклог', 'В работе', 'Завершена'];
export const PRIORITIES = ['Обычный', 'Высокий', 'Низкий'];
export const FIELDS = {title:'Задача',description:'Описание',questions:'Вопросы для уточнения',due:'Срок',owner:'Основной ответственный',holder:'У кого сейчас',status:'Статус',stage:'Текущий этап',nextStep:'Следующий шаг',priority:'Приоритет',completedAt:'Завершена в'};
const starterFunctions = [
  ['cash-position','Ежедневная позиция по денежным средствам'],
  ['cash-forecast','Прогноз денежных потоков и платёжный календарь'],
  ['payments','Платежи и контроль их согласования'],
  ['receipts','Мониторинг поступлений и сверка банковских выписок'],
  ['liquidity','Управление ликвидностью, резервами и остатками группы'],
  ['intercompany','Перераспределение ликвидности и внутригрупповое финансирование'],
  ['banks','Работа с банками и контроль банковских тарифов'],
  ['bank-accounts','Банковские счета, полномочия и доступы к банк-клиенту'],
  ['bank-funding','Привлечение банковского финансирования и управление лимитами'],
  ['bonds','Выпуск, обслуживание и рефинансирование облигаций'],
  ['debt','Реестр долга и календарь обслуживания'],
  ['covenants','Контроль ковенантов и обязательств перед кредиторами'],
  ['security','Банковские гарантии, залоги и поручительства'],
  ['investments','Размещение временно свободных средств'],
  ['financial-risk','Валютные и процентные риски, хеджирование'],
  ['reporting','Казначейская отчётность и показатели'],
  ['controls','Политики казначейства и внутренний контроль'],
  ['systems','Казначейские системы и автоматизация']
];
const makeStarterFunctions = () => starterFunctions.map(([id,name])=>({id,name}));
const starterSections = [
  ['liquidity','Денежные потоки и ликвидность',['cash-position','cash-forecast','liquidity','intercompany','investments']],
  ['operations','Платежи и банковские операции',['payments','receipts','banks','bank-accounts']],
  ['funding','Финансирование и обслуживание долга',['bank-funding','bonds','debt','covenants','security']],
  ['risks','Финансовые риски',['financial-risk']],
  ['governance','Отчётность, контроль и системы',['reporting','controls','systems']]
];
function groupMatrixFunctions(state) {
  state.functionSections=starterSections.map(([id,name])=>({id,name}));
  const sectionsByFunction=new Map(starterSections.flatMap(([id,,functions])=>functions.map(key=>[key,id])));
  state.treasuryFunctions=state.treasuryFunctions.map(row=>({...row,sectionId:sectionsByFunction.get(row.id)||'other'}));
  if(state.treasuryFunctions.some(row=>row.sectionId==='other'))state.functionSections.push({id:'other',name:'Прочие функции'});
  return state;
}
export const blankState = () => groupMatrixFunctions({
  schema:8,revision:0,tasks:[],history:[],comments:[],people:[],banks:[],bankContacts:[],
  treasuryFunctions:makeStarterFunctions(),functionAssignments:[]
});
export function hasRecords(state) {
  const {treasuryFunctions,functionSections}=state;
  const defaults=blankState();
  const matrixEdited=(treasuryFunctions&&JSON.stringify(treasuryFunctions)!==JSON.stringify(defaults.treasuryFunctions))||
    (functionSections&&JSON.stringify(functionSections)!==JSON.stringify(defaults.functionSections));
  return Boolean(state.tasks.length||state.people.length||state.banks?.length||state.functionAssignments?.length||matrixEdited);
}
export function migrateState(s) {
  const next=structuredClone(s);
  if(next.schema===1){next.schema=2;next.people=[];}
  if(next.schema===2)next.schema=3;
  if(next.schema===3)next.schema=4;
  if(next.schema===4){next.schema=5;next.banks=[];next.bankContacts=[];}
  if(next.schema===5){
    next.schema=6;
    next.treasuryFunctions=makeStarterFunctions();
    next.functionAssignments=[];
  }
  if(next.schema===6&&Array.isArray(next.treasuryFunctions)){
    next.schema=7;
    groupMatrixFunctions(next);
  }
  if(next.schema===7){
    next.schema=8;
    if(Array.isArray(next.banks))next.banks=next.banks.map(bank=>({...bank,stage:'',currentStatus:'',nextStep:'',statusDate:'',representatives:[]}));
  }
  if(next.schema===8&&Array.isArray(next.tasks))next.tasks.forEach((t,i)=>{
    t.ownerId??='';t.holderId??='';t.questions??='';t.sortOrder??=i;
  });
  return next;
}
export const uid = () => crypto.randomUUID();
export function today() { const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Novosibirsk',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()); return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-'); }
export function isDate(s) { return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s; }
export const overdue = t => t.status!=='Завершена' && !!t.due && t.due<today();
export function safeLink(value) { try { const u=new URL(value);return ['https:','http:'].includes(u.protocol) ? u.href : null; } catch { return null; } }
export function validateTask(t) {
  if(!Number.isSafeInteger(t.sortOrder)||t.sortOrder<0)throw Error('Некорректный порядок задачи.');
  if(!t.title?.trim()||!t.owner?.trim()||!t.holder?.trim()) throw Error('Укажите название, основного ответственного и текущего исполнителя.');
  if(typeof t.due!=='string'||(t.due!==''&&!isDate(t.due))) throw Error('Укажите корректный срок задачи.');
  if(!STATUSES.includes(t.status)||!PRIORITIES.includes(t.priority)) throw Error('Неизвестный статус или приоритет.');
  if(!Array.isArray(t.links)||t.links.some(l=>!safeLink(l))) throw Error('Каждая ссылка должна начинаться с https:// или http://.');
  for(const [key,limit] of Object.entries({title:250,description:15000,questions:15000,owner:120,holder:120,stage:500,nextStep:1000})) if(typeof t[key]!=='string'||t[key].length>limit) throw Error(`Проверьте поле «${FIELDS[key]}» (до ${limit} символов).`);
}
export function saveTask(state, input, author, comment='') {
  author=author.trim(); if(!author) throw Error('Укажите автора изменения.');
  if(author.length>120||comment.length>15000) throw Error('Слишком длинное имя автора или комментарий.');
  const next=structuredClone(state), now=new Date().toISOString(), old=next.tasks.find(t=>t.id===input.id);
  const task={...input,sortOrder:input.sortOrder??old?.sortOrder??(Math.max(-1,...next.tasks.map(t=>t.sortOrder??-1))+1),questions:input.questions??old?.questions??'',ownerId:input.ownerId||'',holderId:input.holderId||'',id:old?.id||uid(),createdAt:old?.createdAt||now,updatedAt:now,completedAt:input.status==='Завершена'?(old?.completedAt||now):''};
  for(const key of ['owner','holder'])if(task[key+'Id']){const p=(next.people||[]).find(p=>p.id===task[key+'Id']);if(!p)throw Error('Исполнитель не найден в справочнике.');if(!p.active&&task[key+'Id']!==old?.[key+'Id'])throw Error('Архивного исполнителя нельзя назначить заново.');task[key]=p.fullName;}
  validateTask(task);
  const changes=old ? Object.entries(FIELDS).filter(([k])=>old[k]!==task[k]).map(([k,label])=>({field:label,before:String(old[k]||''),after:String(task[k]||'')})) : [{field:'Создание задачи',before:'',after:`${task.title}\nСтатус: ${task.status}\nСрок: ${task.due}\nОтветственный: ${task.owner}\nУ кого сейчас: ${task.holder}`}];
  if(old&&JSON.stringify(old.links)!==JSON.stringify(task.links)) changes.push({field:'Ссылки на результаты',before:old.links.join('\n'),after:task.links.join('\n')});
  if(old)for(const k of ['ownerId','holderId'])if((old[k]||'')!==task[k])changes.push({field:k==='ownerId'?'Исполнитель: основной ответственный':'Исполнитель: у кого сейчас',before:old[k]||'',after:task[k]});
  if(!changes.length&&!comment.trim()) return state;
  if(old) next.tasks[next.tasks.findIndex(t=>t.id===old.id)]=task;else next.tasks.push(task);
  for(const c of changes) next.history.push({id:uid(),taskId:task.id,at:now,author,...c});
  if(comment.trim()) next.comments.push({id:uid(),taskId:task.id,at:now,author,text:comment.trim()});
  next.revision++; return next;
}
export function addComment(state,taskId,author,text) {if(!state.tasks.some(t=>t.id===taskId)) throw Error('Задача не найдена.');if(!author.trim()||!text.trim()) throw Error('Заполните автора и комментарий.');if(author.length>120||text.length>15000) throw Error('Слишком длинное имя или комментарий.');const next=structuredClone(state);next.comments.push({id:uid(),taskId,at:new Date().toISOString(),author:author.trim(),text:text.trim()});next.revision++;return next;}
export function validateState(s) {
  s=migrateState(s);
  if(s?.schema!==8||!Number.isSafeInteger(s.revision)||s.revision<0||
    !['tasks','history','comments','people','banks','bankContacts','treasuryFunctions','functionAssignments','functionSections'].every(key=>Array.isArray(s[key])))throw Error('Формат данных не поддерживается.');
  const personIds=new Set(),emails=new Set();for(const p of s.people){validatePerson(p);if(!p.id||personIds.has(p.id)||emails.has(p.email.toLowerCase()))throw Error('Повторяющийся ID или электронный адрес исполнителя.');personIds.add(p.id);emails.add(p.email.toLowerCase());}
  for(const t of s.tasks)for(const k of ['ownerId','holderId'])if(t[k]&&!personIds.has(t[k]))throw Error('В задаче указан неизвестный исполнитель.');
  const ids=new Set(),orders=new Set(); for(const t of s.tasks){validateTask(t);if(orders.has(t.sortOrder))throw Error('Повторяющийся порядок задач.');orders.add(t.sortOrder);if(!t.id||ids.has(t.id))throw Error('Пустой или повторяющийся ID задачи.');ids.add(t.id);for(const k of ['createdAt','updatedAt'])if(!t[k]||!Number.isFinite(Date.parse(t[k])))throw Error('Некорректная дата записи.');}
  for(const rows of [s.history,s.comments]){const keys=new Set();for(const r of rows){if(!ids.has(r.taskId)||!r.id||keys.has(r.id)||!r.author||!r.at||!Number.isFinite(Date.parse(r.at)))throw Error('Повреждена история или комментарии.');keys.add(r.id);}}
  for(const h of s.history)for(const k of ['field','before','after'])if(typeof h[k]!=='string')throw Error('Повреждено изменение в истории.');
  for(const c of s.comments)if(typeof c.text!=='string'||!c.text.trim())throw Error('Пустой комментарий.');
  const bankIds=new Set(),bankNames=new Set(),contactIds=new Set();
  for(const bank of s.banks){
    validateBank(bank);
    if(bank.ownerId!==undefined&&!personIds.has(bank.ownerId))throw Error('У банка указан неизвестный основной владелец.');
    const name=bank.name.trim().toLocaleLowerCase('ru');
    if(typeof bank.id!=='string'||!bank.id||bankIds.has(bank.id)||bankNames.has(name))throw Error('Повторяется название или ID банка.');
    bankIds.add(bank.id);
    bankNames.add(name);
  }
  for(const contact of s.bankContacts){
    if(typeof contact.id!=='string'||!contact.id||contactIds.has(contact.id)||!bankIds.has(contact.bankId))throw Error('В истории контактов указан неизвестный банк или повторяется ID записи.');
    validateBankContact(contact);
    if(contact.contactedByIds!==undefined)validateContactParticipants(contact.contactedByIds,personIds);
    contactIds.add(contact.id);
  }
  validateFunctionMatrix(s,personIds);
  return s;
}
function validateFunctionMatrix(state,personIds) {
  const order=state.matrixPersonOrder;
  if(order!==undefined&&(!Array.isArray(order)||order.length!==new Set(order).size||order.some(id=>!personIds.has(id)))) {
    throw Error('Некорректный порядок сотрудников в матрице функций.');
  }
  const sectionIds=new Set(),sectionNames=new Set();
  for(const section of state.functionSections){
    if(typeof section.name!=='string'||!section.name.trim()||section.name.length>120)throw Error('Укажите название раздела (до 120 символов).');
    const name=normalizeFunctionName(section.name);
    if(typeof section.id!=='string'||!section.id||sectionIds.has(section.id)||sectionNames.has(name))throw Error('Повторяется название или ID раздела.');
    sectionIds.add(section.id);
    sectionNames.add(name);
  }
  const functions=new Map(),names=new Set();
  for(const row of state.treasuryFunctions){
    validateFunctionName(row.name);
    if(!sectionIds.has(row.sectionId))throw Error('В функции указан неизвестный раздел.');
    const name=normalizeFunctionName(row.name);
    if(typeof row.id!=='string'||!row.id||functions.has(row.id)||names.has(name))throw Error('Повторяется название или ID функции.');
    functions.set(row.id,new Set());
    names.add(name);
  }
  for(const {functionId,personId} of state.functionAssignments){
    const assigned=functions.get(functionId);
    if(!assigned||!personIds.has(personId))throw Error('В матрице указана неизвестная функция или исполнитель.');
    if(assigned.has(personId))throw Error('Назначение в матрице повторяется.');
    assigned.add(personId);
  }
}
const normalizeFunctionName = name => name.trim().toLocaleLowerCase('ru');
function validateFunctionName(name) {
  if(typeof name!=='string'||!name.trim()||name.length>200)throw Error('Укажите название функции (до 200 символов).');
}
export function saveTreasuryFunction(state,{id,name,sectionId}) {
  const next=validateState(state);
  name=name.trim();
  validateFunctionName(name);
  if(next.treasuryFunctions.some(row=>row.id!==id&&normalizeFunctionName(row.name)===normalizeFunctionName(name)))throw Error('Функция с таким названием уже есть.');
  const row=id?next.treasuryFunctions.find(row=>row.id===id):null;
  if(id&&!row)throw Error('Функция не найдена.');
  sectionId??=row?.sectionId||next.functionSections[0]?.id;
  if(!next.functionSections.some(section=>section.id===sectionId))throw Error('Выберите раздел функции.');
  if(row){
    if(row.name===name&&row.sectionId===sectionId)return state;
    row.name=name;
    if(row.sectionId!==sectionId){
      row.sectionId=sectionId;
      next.treasuryFunctions=next.treasuryFunctions.filter(item=>item.id!==id);
      next.treasuryFunctions.push(row);
    }
  }else{
    next.treasuryFunctions.push({id:uid(),name,sectionId});
  }
  next.revision++;
  return next;
}
export function addFunctionSection(state,name) {
  return saveFunctionSection(state,{name});
}
export function saveFunctionSection(state,{id,name}) {
  const next=validateState(state);
  const section=id?next.functionSections.find(item=>item.id===id):null;
  if(id&&!section)throw Error('Раздел не найден.');
  name=name.trim();
  if(!name||name.length>120)throw Error('Укажите название раздела (до 120 символов).');
  if(next.functionSections.some(item=>item.id!==id&&normalizeFunctionName(item.name)===normalizeFunctionName(name)))throw Error('Раздел с таким названием уже есть.');
  if(section?.name===name)return state;
  if(section)section.name=name;
  else next.functionSections.push({id:uid(),name});
  next.revision++;
  return next;
}
export function functionSectionDestination(state,id) {
  const index=state.functionSections.findIndex(section=>section.id===id);
  if(index<0)throw Error('Раздел не найден.');
  return state.functionSections[index-1]??state.functionSections[index+1];
}
export function deleteFunctionSection(state,id) {
  const next=validateState(state);
  const destination=functionSectionDestination(next,id);
  const moved=next.treasuryFunctions.filter(row=>row.sectionId===id);
  if(moved.length){
    if(!destination)throw Error('Создайте другой раздел, чтобы перенести функции.');
    const remaining=next.treasuryFunctions.filter(row=>row.sectionId!==id);
    next.treasuryFunctions=[...remaining,...moved.map(row=>({...row,sectionId:destination.id}))];
  }
  next.functionSections=next.functionSections.filter(section=>section.id!==id);
  next.revision++;
  return next;
}
export function moveTreasuryFunction(state,id,sectionId,targetId='',after=false) {
  const next=validateState(state);
  const rows=next.treasuryFunctions;
  const source=rows.findIndex(row=>row.id===id);
  if(source<0||!next.functionSections.some(section=>section.id===sectionId))throw Error('Функция или раздел не найдены.');
  if(targetId&&!rows.some(row=>row.id===targetId&&row.sectionId===sectionId))throw Error('Строка для переноса не найдена.');
  if(id===targetId)return state;
  const [row]=rows.splice(source,1);
  const changedSection=row.sectionId!==sectionId;
  row.sectionId=sectionId;
  const last=rows.findLastIndex(item=>item.sectionId===sectionId);
  const destination=targetId?rows.findIndex(item=>item.id===targetId)+Number(after):(last<0?rows.length:last+1);
  rows.splice(destination,0,row);
  if(!changedSection){
    const previous=state.treasuryFunctions.filter(item=>item.sectionId===sectionId);
    const current=rows.filter(item=>item.sectionId===sectionId);
    if(current.every((item,i)=>item.id===previous[i]?.id))return state;
  }
  next.revision++;
  return next;
}
export function deleteTreasuryFunction(state,id) {
  const next=validateState(state);
  if(!next.treasuryFunctions.some(row=>row.id===id))throw Error('Функция не найдена.');
  next.treasuryFunctions=next.treasuryFunctions.filter(row=>row.id!==id);
  next.functionAssignments=next.functionAssignments.filter(row=>row.functionId!==id);
  next.revision++;
  return next;
}
export function matrixPeople(state) {
  const ranks=new Map((state.matrixPersonOrder??[]).map((id,index)=>[id,index]));
  return [...state.people].sort((a,b)=>
    (ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity)||a.fullName.localeCompare(b.fullName,'ru'));
}

export function moveMatrixPerson(state,id,targetId,after) {
  if(id===targetId)return state;
  const next=validateState(state);
  const order=matrixPeople(next).map(person=>person.id);
  const source=order.indexOf(id);
  if(source<0||!order.includes(targetId))throw Error('Сотрудник не найден.');
  order.splice(source,1);
  const destination=order.indexOf(targetId)+(after?1:0);
  if(destination===source)return state;
  order.splice(destination,0,id);
  next.matrixPersonOrder=order;
  next.revision++;
  return next;
}

export function setFunctionAssignment(state,functionId,personId,checked) {
  const next=validateState(state);
  if(!next.treasuryFunctions.some(row=>row.id===functionId)||!next.people.some(person=>person.id===personId))throw Error('Функция или исполнитель не найдены.');
  const index=next.functionAssignments.findIndex(row=>row.functionId===functionId&&row.personId===personId);
  if(checked===(index>=0))return state;
  if(checked)next.functionAssignments.push({functionId,personId});
  else next.functionAssignments.splice(index,1);
  next.revision++;
  return next;
}
export function validatePerson(p){if(p.color!==undefined&&!isTeamColor(p.color))throw Error('Выберите цвет из палитры команды.');if(typeof p.fullName!=='string'||!p.fullName.trim()||p.fullName.length>180)throw Error('Укажите ФИО (до 180 символов).');if(typeof p.position!=='string'||!p.position.trim()||p.position.length>200)throw Error('Укажите должность (до 200 символов).');if(typeof p.email!=='string'||p.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email))throw Error('Укажите корректный электронный адрес.');if(typeof p.active!=='boolean')throw Error('Некорректный статус исполнителя.');}
export const BANK_PROFILE_FIELDS=[
  ['stage','Стадия',180],['currentStatus','Где сейчас',3000],['nextStep','Следующий шаг',3000]
];
export const BANK_REPRESENTATIVE_FIELDS=[
  ['name','Контактное лицо',250],['position','Должность',250],['phone','Телефон',180],['email','Email',254]
];
export const BANK_FLAGS=[
  ['factoring','Факторинг','Обсуждаем факторинг'],
  ['lending','Кредитование','Кредитование'],
  ['payroll','ЗП проект','ЗП проект'],
  ['refusal','Отказ','Отказ']
];
function validateBank(bank) {
  for(const [key,label] of BANK_FLAGS){
    if(bank[key]!==undefined&&typeof bank[key]!=='boolean')throw Error(`Некорректная отметка «${label}».`);
  }
  if(typeof bank.name!=='string'||!bank.name.trim()||bank.name.length>180)throw Error('Укажите название банка (до 180 символов).');
  for(const [key,label,limit] of BANK_PROFILE_FIELDS){
    if(typeof bank[key]!=='string'||bank[key].length>limit)throw Error(`Проверьте поле «${label}» (до ${limit} символов).`);
  }
  if(bank.statusDate!==''&&!isDate(bank.statusDate))throw Error('Укажите корректную дату обновления статуса.');
  if(!Array.isArray(bank.representatives))throw Error('Некорректный список контактных лиц банка.');
  for(const representative of bank.representatives){
    for(const [key,label,limit] of BANK_REPRESENTATIVE_FIELDS){
      if(typeof representative[key]!=='string'||representative[key].length>limit||
        (key==='name'&&!representative[key].trim()))throw Error(`Проверьте поле «${label}» (до ${limit} символов).`);
    }
  }
}
function validateBankContact(contact) {
  if(!isDate(contact.date))throw Error('Укажите корректную дату контакта.');
  if(!Number.isFinite(Date.parse(contact.createdAt)))throw Error('Некорректная дата записи контакта.');
  for(const [key,label,limit,required] of [
    ['contactedBy','Кто контактировал',3000,true],
    ['counterparty','С кем контактировали',250,true],
    ['outcome','Статус / договорённости',3000,true],
    ['nextSteps','Дальнейшие шаги',3000,false]
  ]){
    const value=contact[key];
    if(typeof value!=='string'||(required&&!value.trim())||value.length>limit)throw Error(`Проверьте поле «${label}» (до ${limit} символов).`);
  }
}
function validateContactParticipants(ids,personIds) {
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!personIds.has(id))) {
    throw Error('Выберите одного или нескольких сотрудников из команды.');
  }
}
export function saveBank(state,input) {
  const next=validateState(state);
  const index=next.banks.findIndex(bank=>bank.id===input.id);
  if(input.id&&index<0)throw Error('Банк не найден.');
  const previous=next.banks[index];
  const bank={id:previous?.id||uid(),name:input.name.trim()};
  for(const [key] of BANK_PROFILE_FIELDS)bank[key]=(input[key]??previous?.[key]??'').trim();
  bank.statusDate=input.statusDate??previous?.statusDate??'';
  bank.representatives=(input.representatives??previous?.representatives??[]).map(person=>
    Object.fromEntries(BANK_REPRESENTATIVE_FIELDS.map(([key])=>[key,(person[key]??'').trim()])));
  const ownerId=input.ownerId??previous?.ownerId;
  if(ownerId){
    const owner=next.people.find(person=>person.id===ownerId);
    if(!owner||(ownerId!==previous?.ownerId&&!owner.active))throw Error('Выберите основного владельца из команды.');
    bank.ownerId=ownerId;
  }
  for(const [key] of BANK_FLAGS){
    const value=input[key]??previous?.[key];
    if(value!==undefined&&value!==false)bank[key]=value;
  }
  validateBank(bank);
  if(next.banks.some(item=>item.id!==bank.id&&item.name.trim().toLocaleLowerCase('ru')===bank.name.toLocaleLowerCase('ru')))throw Error('Банк с таким названием уже есть.');
  if(previous){
    if(JSON.stringify(previous)===JSON.stringify(bank))return state;
    next.banks[index]=bank;
  }else next.banks.push(bank);
  next.revision++;
  return next;
}
export function moveBank(state,id,targetId,after=false) {
  if(id===targetId)return state;
  const next=validateState(state);
  const source=next.banks.findIndex(bank=>bank.id===id);
  if(source<0||!next.banks.some(bank=>bank.id===targetId))throw Error('Банк для переноса не найден.');
  const [bank]=next.banks.splice(source,1);
  const destination=next.banks.findIndex(item=>item.id===targetId)+(after?1:0);
  if(source===destination)return state;
  next.banks.splice(destination,0,bank);
  next.revision++;
  return next;
}
export function addBankContact(state,input) {
  return saveBankContact(state,input);
}
export function saveBankContact(state,input) {
  const next=validateState(state);
  const index=next.bankContacts.findIndex(contact=>contact.id===input.id);
  if(input.id&&index<0)throw Error('Контакт не найден.');
  const previous=next.bankContacts[index];
  const bankId=previous?.bankId??input.bankId;
  if(!next.banks.some(bank=>bank.id===bankId))throw Error('Банк не найден.');
  const contact={
    id:previous?.id??uid(),bankId,date:input.date??previous?.date,
    contactedBy:(input.contactedBy??previous?.contactedBy??'').trim(),
    counterparty:(input.counterparty??previous?.counterparty??'').trim(),
    outcome:(input.outcome??previous?.outcome??'').trim(),
    nextSteps:(input.nextSteps??previous?.nextSteps??'').trim(),
    createdAt:previous?.createdAt??new Date().toISOString()
  };
  const participantIds=input.contactedByIds??previous?.contactedByIds;
  if(participantIds!==undefined){
    const peopleById=new Map(next.people.map(person=>[person.id,person]));
    validateContactParticipants(participantIds,peopleById);
    if(participantIds.some(id=>!peopleById.get(id).active&&!previous?.contactedByIds?.includes(id))) {
      throw Error('Архивного сотрудника нельзя добавить в контакт.');
    }
    contact.contactedByIds=[...participantIds];
    if(input.contactedByIds!==undefined)contact.contactedBy=participantIds.map(id=>peopleById.get(id).fullName).join('; ');
  }
  validateBankContact(contact);
  if(previous){
    if(JSON.stringify(contact)===JSON.stringify(previous))return state;
    next.bankContacts[index]=contact;
  }else next.bankContacts.push(contact);
  next.revision++;
  return next;
}
export function compareBankContacts(a,b) {
  return b.date.localeCompare(a.date)||Date.parse(b.createdAt)-Date.parse(a.createdAt);
}
export function savePerson(state,input,author){const next=validateState(state),old=next.people.find(p=>p.id===input.id);const p={id:old?.id||uid(),fullName:input.fullName.trim(),email:input.email.trim(),position:input.position.trim(),active:input.active??true};const color=input.color??old?.color;if(color!==undefined&&color!=='')p.color=color;validatePerson(p);if(next.people.some(x=>x.id!==p.id&&x.email.toLowerCase()===p.email.toLowerCase()))throw Error('Исполнитель с таким электронным адресом уже есть.');if(old)next.people[next.people.findIndex(x=>x.id===p.id)]=p;else next.people.push(p);for(const task of [...next.tasks]){const changed={...task};if(task.ownerId===p.id)changed.owner=p.fullName;if(task.holderId===p.id)changed.holder=p.fullName;if(changed.owner!==task.owner||changed.holder!==task.holder){const updated=saveTask(next,changed,author,'ФИО обновлено в справочнике исполнителей.');next.tasks=updated.tasks;next.history=updated.history;next.comments=updated.comments;}}next.revision++;return validateState(next);}


export function moveTask(state,draggedId,targetId,after,author){if(draggedId===targetId)return state;if(!author?.trim())throw Error('Укажите автора изменения.');const next=validateState(state),ordered=[...next.tasks].sort((a,b)=>a.sortOrder-b.sortOrder);const source=ordered.findIndex(t=>t.id===draggedId);if(source<0||!ordered.some(t=>t.id===targetId))throw Error('Задача для переноса не найдена.');const [moved]=ordered.splice(source,1);const destination=ordered.findIndex(t=>t.id===targetId)+(after?1:0);ordered.splice(destination,0,moved);if(source===destination)return state;ordered.forEach((t,i)=>{t.sortOrder=i;});const now=new Date().toISOString();moved.updatedAt=now;next.tasks=ordered;next.history.push({id:uid(),taskId:moved.id,at:now,author:author.trim(),field:'Порядок приоритета в реестре',before:String(source+1),after:String(destination+1)});next.revision++;return next;}

