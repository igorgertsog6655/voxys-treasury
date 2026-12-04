import {validateState,blankState,BANK_FLAGS,BANK_PROFILE_FIELDS,BANK_REPRESENTATIVE_FIELDS} from './model.js';
const taskFields={id:'ID задачи',title:'Задача',due:'Срок',owner:'Основной ответственный',holder:'У кого сейчас',status:'Статус',stage:'Текущий этап',nextStep:'Следующий шаг',priority:'Приоритет',description:'Описание',createdAt:'Создана в',updatedAt:'Изменена в',completedAt:'Завершена в'};
const histFields={id:'ID записи',taskId:'ID задачи',at:'Дата и время',author:'Автор',field:'Поле',before:'Было',after:'Стало'};
const commentFields={id:'ID комментария',taskId:'ID задачи',at:'Дата и время',author:'Автор',text:'Комментарий'};
const personFields={id:'ID исполнителя',fullName:'ФИО',email:'Электронный адрес',position:'Должность',active:'Активен'};
const optionalPersonFields={color:'Цвет'};
const assignmentFields={ownerId:'ID ответственного',holderId:'ID текущего исполнителя'};
const questionFields={questions:'Вопросы для уточнения'};
const orderFields={sortOrder:'Порядок приоритета'};
const bankFields={id:'ID банка',name:'Банк'};
const bankProfileFields={...Object.fromEntries(BANK_PROFILE_FIELDS.map(([key,label])=>[key,label])),statusDate:'Статус обновлён'};
const optionalBankFields={ownerId:'ID основного владельца',...Object.fromEntries(BANK_FLAGS.map(([key,,heading])=>[key,heading]))};
const optionalBankContactFields={contactedByIds:'ID сотрудников контакта'};
const bankRepresentativeFields={bankId:'ID банка',...Object.fromEntries(BANK_REPRESENTATIVE_FIELDS.map(([key,label])=>[key,label]))};
const bankContactFields={id:'ID контакта',bankId:'ID банка',date:'Дата контакта',contactedBy:'Кто контактировал',counterparty:'С кем контактировали',outcome:'Статус / договорённости',nextSteps:'Дальнейшие шаги',createdAt:'Добавлено в'};
const treasuryFunctionFields={id:'ID функции',name:'Функция казначейства'};
const sectionFields={id:'ID раздела',name:'Раздел'};
const functionSectionFields={sectionId:'ID раздела'};
const functionAssignmentFields={functionId:'ID функции',personId:'ID исполнителя'};
function sheet(rows,fields,X) {
  const ws=X.utils.aoa_to_sheet([Object.values(fields),...rows.map(r=>Object.keys(fields).map(k=>r[k]??''))]);
  ws['!cols']=Object.keys(fields).map(k=>({wch:['title','description','questions','text','before','after','url','outcome','nextSteps'].includes(k)?55:24}));
  ws['!autofilter']={ref:ws['!ref']};
  // Text remains text even when it starts with =, +, - or @. Never create formulas from input.
  return ws;
}
export function toWorkbook(state,X=globalThis.XLSX) {
  state=validateState(state);const wb=X.utils.book_new();
  const tasks=state.tasks.map(t=>({...t,due:t.due?new Date(`${t.due}T00:00:00Z`):''}));
  const ws=sheet(tasks,{...taskFields,...assignmentFields,...questionFields,...orderFields},X);for(let i=0;i<tasks.length;i++){const c=ws[`C${i+2}`];if(c)c.z='dd.mm.yyyy';}
  X.utils.book_append_sheet(wb,ws,'Задачи');
  X.utils.book_append_sheet(wb,sheet(state.history,histFields,X),'История');
  X.utils.book_append_sheet(wb,sheet(state.comments,commentFields,X),'Комментарии');
  const links=state.tasks.flatMap(t=>t.links.map(url=>({taskId:t.id,url})));
  X.utils.book_append_sheet(wb,sheet(links,{taskId:'ID задачи',url:'Ссылка'},X),'Результаты');
  X.utils.book_append_sheet(wb,sheet(state.people.map(p=>({...p,active:p.active?'Да':'Нет'})),{...personFields,...optionalPersonFields},X),'Исполнители');
  X.utils.book_append_sheet(wb,sheet(state.banks.map(bank=>({...bank,...Object.fromEntries(BANK_FLAGS.map(([key])=>[key,bank[key]?'Да':'']))})),{...bankFields,...bankProfileFields,...optionalBankFields},X),'Банки');
  const representatives=state.banks.flatMap(bank=>bank.representatives.map(person=>({bankId:bank.id,...person})));
  X.utils.book_append_sheet(wb,sheet(representatives,bankRepresentativeFields,X),'Контактные лица банков');
  const contacts=state.bankContacts.map(c=>({...c,date:new Date(`${c.date}T00:00:00Z`),contactedByIds:c.contactedByIds?JSON.stringify(c.contactedByIds):''}));
  const contactsSheet=sheet(contacts,{...bankContactFields,...optionalBankContactFields},X);
  for(let i=0;i<contacts.length;i++)contactsSheet[`C${i+2}`].z='dd.mm.yyyy';
  X.utils.book_append_sheet(wb,contactsSheet,'Контакты с банками');
  const functions=sheet(state.treasuryFunctions,{...treasuryFunctionFields,...functionSectionFields},X);
  functions['!cols'][1].wch=74;
  X.utils.book_append_sheet(wb,functions,'Функции казначейства');
  X.utils.book_append_sheet(wb,sheet(state.functionSections,sectionFields,X),'Разделы функций');
  X.utils.book_append_sheet(wb,sheet(state.functionAssignments,functionAssignmentFields,X),'Назначения по функциям');
  const settings=[['Параметр','Значение'],['Формат','VOXYS Treasury'],['Версия',9],['Ревизия',state.revision],['Выгружено',new Date().toISOString()],['Часовой пояс','Asia/Novosibirsk']];
  if(state.matrixPersonOrder)settings.push(['Порядок сотрудников в функциях',JSON.stringify(state.matrixPersonOrder)]);
  X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(settings),'Настройки');
  return wb;
}
export const encodeWorkbook=(state,X=globalThis.XLSX)=>X.write(toWorkbook(state,X),{bookType:'xlsx',type:'array',compression:true,cellDates:false});
function readRows(wb,name,fields,X,optionalFields={}) {
  const ws=wb.Sheets[name];if(!ws)throw Error(`В XLSX отсутствует лист «${name}».`);
  const rows=X.utils.sheet_to_json(ws,{header:1,defval:'',raw:true});const header=rows.shift()||[];
  if(Object.values(fields).some(h=>!header.includes(h)))throw Error(`Изменены обязательные заголовки листа «${name}».`);
  return rows.filter(row=>row.some(x=>x!=='')).map(row=>Object.fromEntries(Object.entries({...fields,...optionalFields}).map(([k,h])=>[k,row[header.indexOf(h)]??''])));
}
function readDate(value,X) {
  if(value instanceof Date)return value.toISOString().slice(0,10);
  if(typeof value==='number'){
    const parts=X.SSF.parse_date_code(value);
    if(!parts)throw Error('Некорректная дата в XLSX.');
    return `${parts.y}-${String(parts.m).padStart(2,'0')}-${String(parts.d).padStart(2,'0')}`;
  }
  if(/^\d{2}\.\d{2}\.\d{4}$/.test(value))return value.split('.').reverse().join('-');
  return String(value);
}
export function decodeWorkbook(bytes,X=globalThis.XLSX) {
  const wb=X.read(bytes,{type:'array',cellDates:true});
  // Formulas are not evaluated by this application. Refuse them rather than trust cached results.
  for(const ws of Object.values(wb.Sheets))for(const [key,cell]of Object.entries(ws))if(!key.startsWith('!')&&cell.f)throw Error('В файле есть формулы. Замените их значениями перед импортом.');
  const meta=readRows(wb,'Настройки',{key:'Параметр',value:'Значение'},X);const get=k=>meta.find(r=>r.key===k)?.value;
  const version=Number(get('Версия'));if(get('Формат')!=='VOXYS Treasury'||![1,2,3,4,5,6,7,8,9].includes(version))throw Error('Откройте XLSX, созданный этим приложением (версии 1–9).');
  const s=blankState();s.revision=Number(get('Ревизия'));
  const matrixPersonOrder=get('Порядок сотрудников в функциях');
  if(matrixPersonOrder!==undefined&&matrixPersonOrder!=='')s.matrixPersonOrder=JSON.parse(String(matrixPersonOrder));
  if(version<8)s.schema=version===6?6:7;
  s.tasks=readRows(wb,'Задачи',taskFields,X).map(t=>{const due=readDate(t.due,X);for(const k of Object.keys(t))t[k]=String(t[k]);return {...t,due,links:[]};});
  s.history=readRows(wb,'История',histFields,X).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v instanceof Date?v.toISOString():String(v)])));
  s.comments=readRows(wb,'Комментарии',commentFields,X).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v instanceof Date?v.toISOString():String(v)])));
  if(version>=2){s.people=readRows(wb,'Исполнители',personFields,X,optionalPersonFields).map(p=>{if(!['Да','Нет'].includes(p.active))throw Error('В поле «Активен» укажите Да или Нет.');return {id:String(p.id),fullName:String(p.fullName),email:String(p.email),position:String(p.position),active:p.active==='Да',...(p.color!==''?{color:String(p.color)}:{})};});const assignments=readRows(wb,'Задачи',{id:'ID задачи',...assignmentFields},X);for(let i=0;i<s.tasks.length;i++){s.tasks[i].ownerId=String(assignments[i].ownerId);s.tasks[i].holderId=String(assignments[i].holderId);}}
  if(version>=3){const questions=readRows(wb,'Задачи',questionFields,X);for(let i=0;i<s.tasks.length;i++)s.tasks[i].questions=String(questions[i].questions);}
  if(version>=4){const order=readRows(wb,'Задачи',orderFields,X);for(let i=0;i<s.tasks.length;i++){if(order[i].sortOrder==='')throw Error('Не указан порядок задачи.');s.tasks[i].sortOrder=Number(order[i].sortOrder);}}
  if(version>=5){
    const fields=version>=8?{...bankFields,...bankProfileFields}:bankFields;
    s.banks=readRows(wb,'Банки',fields,X,optionalBankFields).map(row=>{
      const flags={};
      for(const [key] of BANK_FLAGS){
        const value=row[key];
        if(value===true||value===1||['да','true','1','✓','✔','×'].includes(String(value).trim().toLowerCase()))flags[key]=true;
        delete row[key];
      }
      if(row.ownerId==='')delete row.ownerId;
      return {...Object.fromEntries(Object.entries(row).map(([key,value])=>
        [key,key==='statusDate'?readDate(value,X):String(value)])),...flags};
    });
    s.bankContacts=readRows(wb,'Контакты с банками',bankContactFields,X,optionalBankContactFields).map(({contactedByIds,...c})=>({
      ...Object.fromEntries(Object.entries(c).map(([key,value])=>[key,String(value)])),
      date:readDate(c.date,X),
      createdAt:c.createdAt instanceof Date?c.createdAt.toISOString():String(c.createdAt),
      ...(contactedByIds!==''?{contactedByIds:JSON.parse(String(contactedByIds))}:{})
    }));
  }
  if(version>=8){
    const banks=new Map(s.banks.map(bank=>[bank.id,bank]));
    for(const bank of s.banks)bank.representatives=[];
    for(const {bankId,...person} of readRows(wb,'Контактные лица банков',bankRepresentativeFields,X)){
      const bank=banks.get(String(bankId));
      if(!bank)throw Error('Контактное лицо относится к неизвестному банку.');
      bank.representatives.push(Object.fromEntries(Object.entries(person).map(([key,value])=>[key,String(value)])));
    }
  }
  if(version>=6){
    const fields=version===6?treasuryFunctionFields:{...treasuryFunctionFields,...functionSectionFields};
    s.treasuryFunctions=readRows(wb,'Функции казначейства',fields,X)
      .map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,String(value)])));
    s.functionAssignments=readRows(wb,'Назначения по функциям',functionAssignmentFields,X)
      .map(row=>({functionId:String(row.functionId),personId:String(row.personId)}));
    if(version>=7)s.functionSections=readRows(wb,'Разделы функций',sectionFields,X)
      .map(row=>({id:String(row.id),name:String(row.name)}));
  }
  const ids=new Map(s.tasks.map(t=>[t.id,t]));for(const l of readRows(wb,'Результаты',{taskId:'ID задачи',url:'Ссылка'},X)){const t=ids.get(String(l.taskId));if(!t)throw Error('Ссылка относится к неизвестной задаче.');t.links.push(String(l.url));}
  return validateState(s);
}

