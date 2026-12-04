import {compareBankContacts,moveBank,saveBank,saveBankContact,today,BANK_FLAGS,BANK_PROFILE_FIELDS,BANK_REPRESENTATIVE_FIELDS} from './model.js';
import {teamColors,teamColorStyle} from './team-colors.js?v=1';
import {createPinnedTableHeader} from './pinned-table-header.js?v=bank-scroll-1';

const contactFields = [
  ['contactedBy','Кто контактировал'],
  ['counterparty','С кем контактировали',250],
  ['outcome','Статус / договорённости',3000],
  ['nextSteps','Дальнейшие шаги',3000]
];
const ownerField=['ownerId','Основной владелец'];
const contactColumns=[['date','Дата последнего контакта'],...contactFields.slice(0,3)];
const bankNameField=['name','Банк'];
const defaultColumns=[...BANK_FLAGS,ownerField,...BANK_PROFILE_FIELDS.map(field=>
  field[0]==='nextStep'?['nextStep','Дальнейшие шаги',field[2]]:field),...contactColumns];
const columnsByKey=new Map(defaultColumns.map(field=>[field[0],field]));
const flagKeys=new Set(BANK_FLAGS.map(([key])=>key));
const defaultWidths={name:250,ownerId:220,stage:210,currentStatus:300,nextStep:320,date:190,contactedBy:230,counterparty:230,outcome:420};
const columnSettingsKey='voxys.bankColumns';
const minWidth=80,maxWidth=1200;

function readColumnSettings(){
  try{
    const saved=JSON.parse(localStorage.getItem(columnSettingsKey));
    const keys=Array.isArray(saved?.keys)?[...new Set(saved.keys.filter(key=>columnsByKey.has(key)))]:null;
    if(keys&&saved.version!==2&&!keys.includes('payroll')){
      const lendingIndex=keys.indexOf('lending');
      const refusalIndex=keys.indexOf('refusal');
      const position=lendingIndex>=0?lendingIndex+1:refusalIndex>=0?refusalIndex:keys.length;
      keys.splice(position,0,'payroll');
    }
    const widths=Object.fromEntries(Object.entries(saved?.widths??{}).filter(([key,width])=>
      (key==='name'||columnsByKey.has(key))&&Number.isInteger(width)&&width>=minWidth&&width<=maxWidth));
    return {keys:keys??defaultColumns.map(([key])=>key),widths};
  }catch{
    return {keys:defaultColumns.map(([key])=>key),widths:{}};
  }
}

export function createBanksUI({getState,commit,canEdit,isFullySaved,toast,esc,formatDate,icon}) {
  const section=document.getElementById('banks');
  section.innerHTML=`
    <div class="section-heading bank-heading">
      <div><h2>Работа с банками</h2><p>Стадии переговоров, следующие шаги, контактные лица и история общения.</p></div>
      <div class="bank-heading-actions">
        <button id="bank-columns-open" type="button">${icon('grid')} Колонки</button>
        <button id="new-bank" class="primary" type="button">${icon('plus')} Добавить банк</button>
      </div>
    </div>
    <div class="registry">
      <p class="bank-reorder-hint">Перетащите строку за ⋮⋮, чтобы изменить порядок банков.</p>
      <label class="bank-scrollbar bank-scrollbar-top" hidden>
        <span>Горизонтальная прокрутка</span>
        <input type="range" min="0" max="0" step="1" value="0" aria-label="Горизонтальная прокрутка таблицы банков сверху">
      </label>
      <div class="table-scroll bank-table-viewport" id="bank-table-viewport" tabindex="0" role="region" aria-label="Таблица банков">
        <div id="bank-list"></div>
      </div>
      <label class="bank-scrollbar" hidden>
        <span>Горизонтальная прокрутка</span>
        <input type="range" min="0" max="0" step="1" value="0" aria-label="Горизонтальная прокрутка таблицы банков снизу">
      </label>
    </div>`;
  document.body.insertAdjacentHTML('beforeend',`
    <dialog id="bank-columns-dialog" aria-labelledby="bank-columns-title">
      <div class="dialog-head">
        <h2 id="bank-columns-title">Настройка колонок</h2>
        <button type="button" class="icon-button" data-close="bank-columns-dialog" aria-label="Закрыть">${icon('close')}</button>
      </div>
      <div class="dialog-body">
        <p>Порядок сверху вниз соответствует порядку колонок слева направо. Колонка «Банк» закреплена слева.</p>
        <ol id="bank-columns-order"></ol>
        <label>Доступные поля<select id="bank-columns-available"></select></label>
        <button id="bank-columns-add" type="button">${icon('plus')} Добавить колонку</button>
      </div>
      <div class="dialog-foot">
        <button id="bank-columns-reset" type="button">Сбросить</button>
        <button id="bank-columns-save" class="primary" type="button">Применить</button>
      </div>
    </dialog>
    <dialog id="bank-details" aria-labelledby="bank-title">
      <div id="bank-detail-content"></div>
    </dialog>
    <dialog id="bank-editor" aria-labelledby="bank-editor-title">
      <form id="bank-form">
        <div class="dialog-head"><h2 id="bank-editor-title">Новый банк</h2><button type="button" class="icon-button" data-close="bank-editor" aria-label="Закрыть">${icon('close')}</button></div>
        <div class="dialog-body">
          <label>Название банка<input name="bankName" required maxlength="180"></label>
          <label>Основной владелец<select name="ownerId"></select></label>
          <div class="form-grid">
            <label>Стадия<input name="stage" maxlength="180"></label>
            <label>Статус обновлён<input type="date" name="statusDate"></label>
          </div>
          ${BANK_PROFILE_FIELDS.slice(1).map(([key,label,limit])=>`<label>${label}<textarea name="${key}" rows="3" maxlength="${limit}"></textarea></label>`).join('')}
          <section class="detail-section" aria-label="Контактные лица">
            <h3>Контактные лица</h3>
            <div id="bank-representative-editor"></div>
            <button type="button" class="subtle" id="new-bank-representative">${icon('plus')} Добавить контактное лицо</button>
          </section>
          <p class="form-error" role="alert"></p>
        </div>
        <div class="dialog-foot"><button type="button" data-close="bank-editor">Отмена</button><button class="primary" type="submit">Сохранить банк</button></div>
      </form>
    </dialog>
    <dialog id="bank-person-editor" aria-labelledby="bank-person-title">
      <form id="bank-person-form">
        <div class="dialog-head"><h2 id="bank-person-title">Добавить контактное лицо</h2><button type="button" class="icon-button" data-close="bank-person-editor" aria-label="Закрыть">${icon('close')}</button></div>
        <div class="dialog-body">
          ${BANK_REPRESENTATIVE_FIELDS.map(([key,label,limit])=>`<label>${label}<input name="${key}" maxlength="${limit}" ${key==='name'?'required':''}></label>`).join('')}
          <p class="form-error" role="alert"></p>
        </div>
        <div class="dialog-foot"><button type="button" data-close="bank-person-editor">Отмена</button><button type="submit" class="primary">Сохранить контактное лицо</button></div>
      </form>
    </dialog>
    <dialog id="bank-contact-editor" aria-labelledby="bank-contact-title">
      <form id="bank-contact-form">
        <div class="dialog-head"><div><div class="eyebrow" id="contact-bank-name"></div><h2 id="bank-contact-title">Новый контакт</h2></div><button type="button" class="icon-button" data-close="bank-contact-editor" aria-label="Закрыть">${icon('close')}</button></div>
        <div class="dialog-body">
          <label>Дата контакта<input type="date" name="date" required></label>
          <div class="form-grid">
            <div class="bank-participant-field"><span id="bank-participant-label">Кто контактировал</span>
              <details id="bank-staff" class="bank-participant-picker">
                <summary aria-labelledby="bank-participant-label bank-staff-summary"><span id="bank-staff-summary">Выберите сотрудников</span></summary>
                <div id="bank-staff-options"></div>
              </details>
              <small id="bank-staff-legacy"></small>
            </div>
            <label>С кем контактировали<input name="counterparty" list="bank-representatives" required maxlength="250" placeholder="Имя и должность"></label>
          </div>
          <datalist id="bank-representatives"></datalist>
          <label>Статус / договорённости<textarea name="outcome" rows="4" required maxlength="3000"></textarea></label>
          <label>Дальнейшие шаги<textarea name="nextSteps" rows="3" maxlength="3000"></textarea></label>
          <p class="form-error" role="alert"></p>
        </div>
        <div class="dialog-foot"><button type="button" data-close="bank-contact-editor">Отмена</button><button class="primary" type="submit">Сохранить контакт</button></div>
      </form>
    </dialog>`);

  const details=document.getElementById('bank-details');
  const bankEditor=document.getElementById('bank-editor');
  const contactEditor=document.getElementById('bank-contact-editor');
  const personEditor=document.getElementById('bank-person-editor');
  const personForm=personEditor.querySelector('form');
  let personBankId='';
  const bankForm=bankEditor.querySelector('form');
  const contactForm=contactEditor.querySelector('form');
  const representativeEditor=document.getElementById('bank-representative-editor');
  const bankList=document.getElementById('bank-list');
  const viewport=document.getElementById('bank-table-viewport');
  const scrollBars=[...section.querySelectorAll('.bank-scrollbar')];
  const scrollRanges=scrollBars.map(bar=>bar.querySelector('input'));
  let editedBankId='',contactBankId='',editedContactId='';
  let draft=null;
  let savingFlags=false;
  const pendingFlags=new Map();

  let columnSettings=readColumnSettings(),pendingColumns;
  const columnsDialog=document.getElementById('bank-columns-dialog');
  const columnsOrder=document.getElementById('bank-columns-order');
  const columnsAvailable=document.getElementById('bank-columns-available');
  const columnsAdd=document.getElementById('bank-columns-add');
  const widthOf=key=>columnSettings.widths[key]??defaultWidths[key]??112;
  const visibleKeys=()=>['name',...columnSettings.keys];
  const tableWidth=()=>visibleKeys().reduce((width,key)=>width+widthOf(key),0);
  function saveColumnSettings(){
    try{localStorage.setItem(columnSettingsKey,JSON.stringify({...columnSettings,version:2}));}
    catch{toast('Настройки применены, но браузер не сохранил их.');}
  }
  function renderColumnSettings(focusIndex){
    columnsOrder.innerHTML=pendingColumns.keys.map((key,index)=>{
      const label=columnsByKey.get(key)[1];
      return `<li><span>${label}</span><div class="bank-column-actions">
        <button type="button" data-column-action="up" data-index="${index}" aria-label="Сдвинуть левее: ${label}"${index===0?' disabled':''}>↑</button>
        <button type="button" data-column-action="down" data-index="${index}" aria-label="Сдвинуть правее: ${label}"${index===pendingColumns.keys.length-1?' disabled':''}>↓</button>
        <button type="button" data-column-action="hide" data-index="${index}" aria-label="Скрыть: ${label}">${icon('trash')}</button>
      </div></li>`;
    }).join('');
    const available=defaultColumns.filter(([key])=>!pendingColumns.keys.includes(key));
    columnsAvailable.innerHTML=available.length?available.map(([key,label])=>`<option value="${key}">${label}</option>`).join(''):
      '<option value="">Все поля добавлены</option>';
    columnsAvailable.disabled=columnsAdd.disabled=!available.length;
    if(focusIndex!==undefined){
      const row=columnsOrder.children[Math.min(focusIndex,pendingColumns.keys.length-1)];
      (row?.querySelector('button:not(:disabled)')??columnsAvailable).focus();
    }
  }
  document.getElementById('bank-columns-open').onclick=()=>{
    if(draft)return toast('Сохраните или отмените правку в открытой ячейке.');
    pendingColumns={keys:[...columnSettings.keys],widths:{...columnSettings.widths}};
    renderColumnSettings();
    columnsDialog.showModal();
  };
  columnsOrder.onclick=event=>{
    const button=event.target.closest('[data-column-action]');
    if(!button)return;
    const index=Number(button.dataset.index);
    const [key]=pendingColumns.keys.splice(index,1);
    const action=button.dataset.columnAction;
    const destination=index+(action==='up'?-1:1);
    if(action!=='hide')pendingColumns.keys.splice(destination,0,key);
    renderColumnSettings(action==='hide'?index:destination);
  };
  columnsAdd.onclick=()=>{
    if(!columnsAvailable.value)return;
    pendingColumns.keys.push(columnsAvailable.value);
    renderColumnSettings(pendingColumns.keys.length-1);
  };
  document.getElementById('bank-columns-reset').onclick=()=>{
    pendingColumns={keys:defaultColumns.map(([key])=>key),widths:{}};
    renderColumnSettings();
  };
  document.getElementById('bank-columns-save').onclick=()=>{
    columnSettings=pendingColumns;
    saveColumnSettings();
    columnsDialog.close();
    render();
  };

  function resizeColumn(handle,width){
    const key=handle.dataset.bankResize;
    const value=Math.max(minWidth,Math.min(maxWidth,Math.round(width)));
    columnSettings.widths[key]=value;
    const table=handle.closest('table');
    table.querySelector(`col[data-bank-col="${key}"]`).style.width=`${value}px`;
    table.style.width=`${tableWidth()}px`;
    handle.setAttribute('aria-valuenow',String(value));
    syncScrollbar();
  }
  let resizing=null;
  bankList.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('[data-bank-resize]');
    if(!handle||event.button!==0||resizing)return;
    event.preventDefault();
    handle.focus({preventScroll:true});
    handle.setPointerCapture(event.pointerId);
    resizing={handle,pointerId:event.pointerId,start:event.clientX,width:widthOf(handle.dataset.bankResize)};
  });
  bankList.addEventListener('pointermove',event=>{
    if(resizing?.pointerId!==event.pointerId)return;
    resizeColumn(resizing.handle,resizing.width+event.clientX-resizing.start);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    bankList.addEventListener(type,event=>{
      if(resizing?.pointerId!==event.pointerId)return;
      resizing=null;
      saveColumnSettings();
    });
  }
  bankList.addEventListener('keydown',event=>{
    const handle=event.target.closest('[data-bank-resize]');
    if(!handle||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    resizeColumn(handle,widthOf(handle.dataset.bankResize)+(event.key==='ArrowRight'?10:-10));
    saveColumnSettings();
  });

  function syncScrollbar() {
    const max=Math.max(0,viewport.scrollWidth-viewport.clientWidth);
    for(const range of scrollRanges){
      range.max=String(max);
      range.value=String(Math.round(viewport.scrollLeft));
    }
    for(const bar of scrollBars)bar.hidden=max===0;
  }
  for(const range of scrollRanges)range.addEventListener('input',()=>{
    viewport.scrollLeft=Number(range.value);
    syncScrollbar();
  });
  viewport.addEventListener('scroll',syncScrollbar,{passive:true});
  const updatePinnedHeader=createPinnedTableHeader(viewport,syncScrollbar,scrollBars[0]);

  function addRepresentative(person={}) {
    representativeEditor.insertAdjacentHTML('beforeend',`
      <div class="bank-representative comment" data-bank-representative>
        <div class="form-grid">${BANK_REPRESENTATIVE_FIELDS.map(([key,label,limit])=>`
          <label>${label}<input name="representative-${key}" maxlength="${limit}" ${key==='name'?'required':''} value="${esc(person[key]||'')}"></label>`).join('')}</div>
        <button type="button" class="icon-button action-icon delete-icon" data-remove-bank-representative
          title="Убрать контактное лицо" aria-label="Убрать контактное лицо">${icon('trash')}</button>
      </div>`);
  }
  document.getElementById('new-bank-representative').onclick=()=>{
    addRepresentative();
    representativeEditor.lastElementChild.querySelector('input').focus();
  };
  representativeEditor.addEventListener('click',event=>{
    const remove=event.target.closest('[data-remove-bank-representative]');
    remove?.closest('[data-bank-representative]').remove();
  });

  function peopleOptions(selected=[]) {
    return getState().people.filter(person=>person.active||selected.includes(person.id))
      .sort((a,b)=>a.fullName.localeCompare(b.fullName,'ru'));
  }
  function personLabel(person) {
    return `${person.fullName}${person.active?'':' · архив'}`;
  }
  function ownerOptions(id) {
    return '<option value="">Не назначен</option>'+peopleOptions([id]).map(person=>
      `<option value="${esc(person.id)}"${person.id===id?' selected':''}>${esc(personLabel(person))}</option>`).join('');
  }
  function contactPeople(contact) {
    if(!contact.contactedByIds)return contact.contactedBy;
    return contact.contactedByIds.map(id=>getState().people.find(person=>person.id===id)?.fullName)
      .filter(Boolean).join('; ')||contact.contactedBy;
  }
  const staffOptions=document.getElementById('bank-staff-options');
  function updateStaffSummary() {
    const selected=[...staffOptions.querySelectorAll('input:checked')];
    document.getElementById('bank-staff-summary').textContent=selected.length
      ?selected.map(input=>input.dataset.name).join(', '):'Выберите сотрудников';
  }
  staffOptions.addEventListener('change',updateStaffSummary);

  function inlineActions() {
    const disabled=draft.saving?' disabled':'';
    return `<div class="bank-inline-actions">
      <button type="submit" class="primary"${disabled}>Сохранить</button>
      <button type="button" class="subtle" data-bank-inline-cancel${disabled}>Отмена</button>
    </div>`;
  }
  function inlineInput(field,limit,name,value,description='',required=false) {
    const attributes=`name="${name}"${description?` aria-label="${description}"`:''}${required?' required':''}${draft.saving?' readonly':''}`;
    if(field==='ownerId')return `<select ${attributes}${draft.saving?' disabled':''}>${ownerOptions(value)}</select>`;
    if(field==='date')return `<input type="date" ${attributes} value="${esc(value)}">`;
    if(limit>250)return `<textarea rows="3" maxlength="${limit}" ${attributes}>${esc(value)}</textarea>`;
    return `<input maxlength="${limit}" ${attributes} value="${esc(value)}">`;
  }
  function inlineCell(bank,[field,label,limit],{contact,fallback=''}={}) {
    const description=esc(`${label}: ${bank.name}`);
    if(draft?.id===bank.id&&draft.field===field){
      return `<td><form class="bank-inline-form">
        ${inlineInput(field,limit,'value',draft.value,description,field==='name'||(field!=='nextSteps'&&contactColumns.some(([key])=>key===field)))}
        ${inlineActions()}
      </form></td>`;
    }
    const isContact=contact!==undefined;
    const value=isContact?contact?.[field]:bank[field];
    const displayValue=field==='ownerId'?getState().people.find(person=>person.id===value)?.fullName:
      field==='contactedBy'&&contact?contactPeople(contact):value;
    const display=field==='date'?(value?formatDate(value):'Добавить контакт'):(displayValue||'—');
    const editLabel=isContact&&!contact?`Добавить первый контакт: ${description}`:`Изменить поле «${description}»`;
    const edit=`<button type="button" class="bank-inline-edit${field==='name'?' bank-name-pencil':''}" data-bank-inline="${esc(bank.id)}" data-bank-field="${field}"
      data-contact-id="${esc(contact?.id||'')}" aria-label="${editLabel}" title="${editLabel}">
      ${field==='name'?'':`<span class="bank-summary">${esc(display)}</span>`}<span class="bank-inline-icon" aria-hidden="true">${icon('edit')}</span>
    </button>`;
    if(field==='name')return `<td><div class="bank-name-cell">
      <span class="bank-grip" draggable="true" role="button" tabindex="0" data-bank-drag="${esc(bank.id)}"
        aria-label="Переместить банк: ${esc(bank.name)}" title="Перетащить · Alt + ↑ или ↓">⋮⋮</span>
      <button class="bank-name" type="button" data-bank="${esc(bank.id)}">${esc(bank.name)}</button>
      <button type="button" class="bank-add-contact" data-add-bank-contact="${esc(bank.id)}" title="Добавить контакт" aria-label="Добавить контакт: ${esc(bank.name)}">${icon('plus')}</button>${edit}
    </div></td>`;
    return `<td>${edit}${!value&&fallback?`<small class="bank-summary muted">Из последнего контакта: ${esc(fallback)}</small>`:''}</td>`;
  }
  function renderBankColumn(bank,[key,,heading],latest){
    if(flagKeys.has(key))return `<td class="bank-flag"><label class="bank-flag-control">
      <input type="checkbox" data-bank-flag="${key}" data-bank-id="${esc(bank.id)}"
        aria-label="${heading} — ${esc(bank.name)}"${(pendingFlags.get(bank.id)?.[key]??bank[key])?' checked':''}>
      ${key==='refusal'?'<span class="bank-refusal-mark" aria-hidden="true">×</span>':''}
    </label></td>`;
    if(key==='nextStep'&&latest)return inlineCell(bank,contactFields[3],{contact:latest});
    const contact=contactColumns.some(([field])=>field===key)?latest??null:undefined;
    return inlineCell(bank,columnsByKey.get(key),{contact});
  }
  function render() {
    const activeEditor=document.activeElement?.closest('.bank-inline-form');
    const active=document.activeElement;
    const focusedName=bankList.contains(activeEditor)?active.name:'';
    const selection=focusedName&&typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
    const {banks,bankContacts,people}=getState();
    const colorFor=teamColors(people);
    const latestByBank=new Map();
    for(const contact of bankContacts){
      const latest=latestByBank.get(contact.bankId);
      if(!latest||compareBankContacts(contact,latest)<=0)latestByBank.set(contact.bankId,contact);
    }
    const columns=columnSettings.keys.map(key=>columnsByKey.get(key));
    const scrollLeft=viewport.scrollLeft;
    bankList.innerHTML=banks.length?`
      <table class="bank-table" style="width:${tableWidth()}px">
        <colgroup>${visibleKeys().map(key=>`<col data-bank-col="${key}" style="width:${widthOf(key)}px">`).join('')}</colgroup>
        <thead><tr>${[bankNameField,...columns].map(([key,label])=>`<th scope="col"${flagKeys.has(key)?' class="bank-flag"':''}>${label}
          <span class="bank-column-resize" data-bank-resize="${key}" role="separator" tabindex="0"
            aria-orientation="vertical" aria-label="Ширина колонки «${label}»"
            aria-valuemin="${minWidth}" aria-valuemax="${maxWidth}" aria-valuenow="${widthOf(key)}" title="Потяните, чтобы изменить ширину"></span>
        </th>`).join('')}</tr></thead>
        <tbody>${banks.map(bank=>{
          const latest=latestByBank.get(bank.id);
          return `<tr data-bank-row="${esc(bank.id)}"${teamColorStyle(bank.ownerId?colorFor(bank.ownerId):'')}>
            ${inlineCell(bank,['name','Название банка',180])}
            ${columns.map(field=>renderBankColumn(bank,field,latest)).join('')}
          </tr>`;
        }).join('')}</tbody>
      </table>`:`<div class="empty"><span class="module-symbol">${icon('phone')}</span><h3>Добавьте первый банк</h3><p>Откройте карточку банка, чтобы записать итоги звонка или встречи.</p></div>`;
    viewport.scrollLeft=scrollLeft;
    updatePinnedHeader(bankList.querySelector('.bank-table'));
    const input=focusedName&&bankList.querySelector('.bank-inline-form')?.elements[focusedName];
    if(input){
      input.focus({preventScroll:true});
      if(selection)input.setSelectionRange(...selection);
    }
  }

  function closeInline() {
    const {id,field}=draft;
    draft=null;
    render();
    [...bankList.querySelectorAll('[data-bank-inline]')].find(button=>
      button.dataset.bankInline===id&&button.dataset.bankField===field)?.focus({preventScroll:true});
  }
  const hasUnsaved=()=>savingFlags||Boolean(draft&&draft.value!==draft.original);

  let draggedRow=null,dropRow=null;
  function clearDropRow() {
    dropRow?.classList.remove('bank-drop-before','bank-drop-after');
    dropRow=null;
  }
  function endDrag() {
    draggedRow?.classList.remove('bank-row-dragging');
    draggedRow=null;
    clearDropRow();
  }
  function canReorder() {
    if(draft){toast('Сохраните или отмените правку в открытой ячейке.');return false;}
    if(!canEdit()){toast('Дождитесь завершения сохранения.');return false;}
    return true;
  }
  async function reorder(id,target,after,restoreFocus=false) {
    if(!canReorder())return;
    try{
      const state=getState(),next=moveBank(state,id,target,after);
      if(next===state)return;
      await commit(next);
      if(restoreFocus)[...bankList.querySelectorAll('[data-bank-drag]')]
        .find(grip=>grip.dataset.bankDrag===id)?.focus({preventScroll:true});
    }catch(err){toast(err.message);}
  }
  function insertAfter(row,y) {
    const rect=row.getBoundingClientRect();
    return y>rect.top+rect.height/2;
  }
  bankList.addEventListener('dragstart',event=>{
    const grip=event.target.closest('[data-bank-drag]');
    if(!grip)return;
    if(!canReorder()){event.preventDefault();return;}
    draggedRow=grip.closest('[data-bank-row]');
    draggedRow.classList.add('bank-row-dragging');
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',grip.dataset.bankDrag);
  });
  bankList.addEventListener('dragover',event=>{
    if(!draggedRow)return;
    const row=event.target.closest('[data-bank-row]');
    clearDropRow();
    if(!row||row===draggedRow)return;
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
    dropRow=row;
    row.classList.add(insertAfter(row,event.clientY)?'bank-drop-after':'bank-drop-before');
  });
  bankList.addEventListener('dragleave',event=>{
    if(!bankList.contains(event.relatedTarget))clearDropRow();
  });
  bankList.addEventListener('drop',event=>{
    if(!draggedRow)return;
    const row=event.target.closest('[data-bank-row]');
    const id=draggedRow.dataset.bankRow;
    endDrag();
    if(!row||row.dataset.bankRow===id)return;
    event.preventDefault();
    void reorder(id,row.dataset.bankRow,insertAfter(row,event.clientY));
  });
  bankList.addEventListener('dragend',endDrag);
  bankList.addEventListener('keydown',event=>{
    const grip=event.target.closest('[data-bank-drag]');
    if(!grip||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const row=grip.closest('[data-bank-row]'),down=event.key==='ArrowDown';
    const target=down?row.nextElementSibling:row.previousElementSibling;
    if(target?.dataset.bankRow)void reorder(grip.dataset.bankDrag,target.dataset.bankRow,down,true);
  });
  bankList.addEventListener('change',async event=>{
    const checkbox=event.target.closest('[data-bank-flag]');
    const key=checkbox?.dataset.bankFlag;
    if(!flagKeys.has(key))return;
    const bank=getState().banks.find(item=>item.id===checkbox.dataset.bankId);
    if(!bank)return;
    if(!savingFlags&&!canEdit()){
      checkbox.checked=Boolean(bank[key]);
      return toast('Дождитесь завершения сохранения.');
    }
    const changes=pendingFlags.get(bank.id)??{};
    changes[key]=checkbox.checked;
    pendingFlags.set(bank.id,changes);
    if(savingFlags)return;

    savingFlags=true;
    try{
      while(pendingFlags.size){
        const batch=[...pendingFlags];
        pendingFlags.clear();
        const state=getState();
        let next=state;
        for(const [id,flags] of batch){
          const current=next.banks.find(item=>item.id===id);
          if(!current)throw Error('Банк не найден.');
          next=saveBank(next,{id,name:current.name,...flags});
        }
        if(next!==state)await commit(next);
      }
    }catch(err){
      pendingFlags.clear();
      render();
      toast('Не удалось сохранить отметки: '+err.message);
    }finally{
      savingFlags=false;
    }
  });
  bankList.addEventListener('click',event=>{
    if(event.target.closest('[data-bank-inline-cancel]')&&draft&&!draft.saving)return closeInline();
    const button=event.target.closest('[data-bank-inline]');
    if(!button)return;
    if(!canEdit())return toast('Редактирование сейчас недоступно. Проверьте статус сохранения.');
    if(hasUnsaved())return toast('Сохраните или отмените правку в открытой ячейке.');
    const state=getState();
    const bank=state.banks.find(item=>item.id===button.dataset.bankInline);
    if(!bank)return;
    const field=button.dataset.bankField;
    const isContact=field==='nextSteps'||contactColumns.some(([key])=>key===field);
    const contact=state.bankContacts.find(item=>item.id===button.dataset.contactId&&item.bankId===bank.id);
    if(isContact&&(!contact||field==='contactedBy')){
      if(draft)closeInline();
      return openContactEditor(bank,contact);
    }
    const value=isContact?contact[field]:(bank[field]??'');
    draft={id:bank.id,field,contactId:contact?.id,original:value,value,saving:false};
    render();
    bankList.querySelector('.bank-inline-form')?.elements.value?.focus();
  });
  bankList.addEventListener('input',event=>{
    if(!draft||!event.target.closest('.bank-inline-form'))return;
    draft.value=event.target.value;
  });
  bankList.addEventListener('keydown',event=>{
    const form=event.target.closest('.bank-inline-form');
    if(!form||!draft||draft.saving)return;
    if(event.key==='Escape'){event.preventDefault();closeInline();}
    if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();form.requestSubmit();}
  });
  bankList.addEventListener('submit',async event=>{
    if(!event.target.matches('.bank-inline-form'))return;
    event.preventDefault();
    if(!draft||draft.saving||!canEdit())return;
    const state=getState();
    const bank=state.banks.find(item=>item.id===draft.id);
    try{
      const contact=state.bankContacts.find(item=>item.id===draft.contactId&&item.bankId===draft.id);
      const record=draft.contactId?contact:bank;
      const stale=!record||(record[draft.field]??'')!==draft.original;
      if(!bank||stale)return toast('Данные изменились. Скопируйте правку, отмените её и откройте актуальное значение.');
      const change={[draft.field]:draft.value};
      const next=contact?saveBankContact(state,{id:contact.id,...change}):
        saveBank(state,{id:bank.id,name:bank.name,...change});
      if(next!==state){
        draft.saving=true;
        render();
        await commit(next);
      }
      closeInline();
      if(next!==state&&isFullySaved())toast('Поле сохранено');
    }catch(err){
      draft.saving=false;
      render();
      toast(err.message);
    }
  });

  function showDetails(id) {
    const {banks,bankContacts}=getState();
    const bank=banks.find(item=>item.id===id);
    if(!bank)return;
    const history=bankContacts.filter(c=>c.bankId===id).reverse().sort(compareBankContacts);
    document.getElementById('bank-detail-content').innerHTML=`
      <div class="dialog-head">
        <div class="detail-title-wrap"><div class="eyebrow">КАРТОЧКА БАНКА</div><h2 id="bank-title">${esc(bank.name)}</h2></div>
        <button type="button" class="icon-button" data-close="bank-details" aria-label="Закрыть">${icon('close')}</button>
      </div>
      <div class="dialog-body">
        <div class="bank-history-heading">
          <h3>Статус и контакты банка</h3>
          <div class="bank-actions">
            <button id="rename-bank" type="button" class="icon-button action-icon"
              title="Редактировать карточку банка" aria-label="Редактировать карточку банка">${icon('edit')}</button>
            <button id="new-bank-contact" type="button" class="primary">${icon('plus')} Добавить контакт</button>
          </div>
        </div>
        <dl class="detail-grid bank-profile">
          <div><dt>Основной владелец</dt><dd>${esc(getState().people.find(person=>person.id===bank.ownerId)?.fullName||'—')}</dd></div>
          ${BANK_PROFILE_FIELDS.map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(bank[key]||'—')}</dd></div>`).join('')}
          <div><dt>Статус обновлён</dt><dd>${bank.statusDate?formatDate(bank.statusDate):'—'}</dd></div>
        </dl>
        <section class="detail-section">
          <div class="bank-history-heading">
            <h3>Контактные лица <span class="muted">(${bank.representatives.length})</span></h3>
            <button id="add-bank-person" type="button" class="primary">${icon('plus')} Добавить контактное лицо</button>
          </div>
          ${bank.representatives.map((person,index)=>`<article class="comment bank-representative">
            <div class="comment-header"><strong>${esc(person.name)}</strong>
              <button type="button" class="icon-button action-icon delete-icon" data-delete-bank-person="${index}" title="Удалить контактное лицо" aria-label="Удалить контактное лицо: ${esc(person.name)}">${icon('trash')}</button>
            </div>
            <dl class="detail-grid">${BANK_REPRESENTATIVE_FIELDS.slice(1).filter(([key])=>person[key]).map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(person[key])}</dd></div>`).join('')}</dl>
          </article>`).join('')||'<p class="muted">Контактные лица не указаны.</p>'}
        </section>
        <h3>История контактов <span class="muted">(${history.length})</span></h3>
        ${history.map(contact=>`
          <article class="comment bank-contact">
            <div class="comment-header"><strong><time datetime="${esc(contact.date)}">${formatDate(contact.date)}</time></strong><button type="button" class="icon-button action-icon" data-edit-bank-contact="${esc(contact.id)}" title="Редактировать контакт" aria-label="Редактировать контакт от ${esc(formatDate(contact.date))}">${icon('edit')}</button></div>
            <dl class="detail-grid">${contactFields.map(([key,label])=>`<div><dt>${label}</dt><dd>${esc((key==='contactedBy'?contactPeople(contact):contact[key])||'—')}</dd></div>`).join('')}</dl>
          </article>`).join('')||'<p class="muted">Контактов пока нет. Добавьте первую запись после звонка или встречи.</p>'}
      </div>`;
    document.getElementById('rename-bank').onclick=()=>openBankEditor(bank);
    document.getElementById('new-bank-contact').onclick=()=>openContactEditor(bank);
    document.getElementById('add-bank-person').onclick=()=>{
      if(!canEdit())return toast('Редактирование сейчас недоступно. Проверьте режим хранения.');
      personBankId=bank.id;
      personForm.reset();
      personForm.querySelector('.form-error').textContent='';
      personEditor.showModal();
    };
    for(const button of details.querySelectorAll('[data-delete-bank-person]'))button.onclick=async()=>{
      if(!canEdit())return toast('Редактирование сейчас недоступно. Проверьте режим хранения.');
      const index=Number(button.dataset.deleteBankPerson);
      const state=getState(),current=state.banks.find(item=>item.id===id);
      if(!current||JSON.stringify(current.representatives)!==JSON.stringify(bank.representatives)){
        showDetails(id);
        return toast('Контактные лица обновились. Выберите запись заново.');
      }
      button.disabled=true;
      try{
        await commit(saveBank(state,{id,name:current.name,representatives:current.representatives.filter((_,i)=>i!==index)}));
        showDetails(id);
        if(isFullySaved())toast('Контактное лицо удалено');
      }catch(err){button.disabled=false;toast(err.message);}
    };
    for(const button of details.querySelectorAll('[data-edit-bank-contact]'))button.onclick=()=>{
      const contact=getState().bankContacts.find(item=>item.id===button.dataset.editBankContact);
      if(contact)openContactEditor(bank,contact);
    };
    if(!details.open)details.showModal();
  }

  function openBankEditor(bank) {
    if(!canEdit())return toast('Редактирование сейчас недоступно. Проверьте статус сохранения.');
    editedBankId=bank?.id||'';
    document.getElementById('bank-editor-title').textContent=bank?'Редактировать банк':'Новый банк';
    bankForm.elements.bankName.value=bank?.name||'';
    bankForm.elements.ownerId.innerHTML=ownerOptions(bank?.ownerId);
    for(const key of [...BANK_PROFILE_FIELDS.map(([key])=>key),'statusDate'])bankForm.elements[key].value=bank?.[key]||'';
    representativeEditor.replaceChildren();
    for(const person of bank?.representatives||[])addRepresentative(person);
    bankForm.querySelector('.form-error').textContent='';
    bankEditor.showModal();
  }

  function openContactEditor(bank,contact) {
    if(!canEdit())return toast('Редактирование сейчас недоступно. Проверьте статус сохранения.');
    contactBankId=bank.id;
    editedContactId=contact?.id||'';
    contactForm.reset();
    document.getElementById('bank-contact-title').textContent=contact?'Редактировать контакт':'Новый контакт';
    contactForm.elements.date.value=contact?.date||today();
    for(const key of ['counterparty','outcome','nextSteps'])contactForm.elements[key].value=contact?.[key]||'';
    document.getElementById('contact-bank-name').textContent=bank.name;
    const legacyMatches=peopleOptions().filter(person=>person.fullName===contact?.contactedBy);
    const selected=contact?.contactedByIds??(legacyMatches.length===1?[legacyMatches[0].id]:[]);
    staffOptions.innerHTML=peopleOptions(selected).map(person=>
      `<label><input type="checkbox" name="contactedByIds" value="${esc(person.id)}" data-name="${esc(person.fullName)}"${selected.includes(person.id)?' checked':''}> ${esc(personLabel(person))}</label>`).join('')
      ||'<p>В «Команде» пока нет активных сотрудников.</p>';
    document.getElementById('bank-staff').open=false;
    document.getElementById('bank-staff-legacy').textContent=contact&&!contact.contactedByIds
      ?`В прежней записи: ${contact.contactedBy}`:'';
    updateStaffSummary();
    document.getElementById('bank-representatives').innerHTML=bank.representatives
      .map(person=>`<option value="${esc(person.name)}"></option>`).join('');
    contactForm.querySelector('.form-error').textContent='';
    contactEditor.showModal();
  }

  function onSave(form,dialog,save,message,afterSave) {
    form.onsubmit=async event=>{
      event.preventDefault();
      const error=form.querySelector('.form-error');
      if(!canEdit()){
        error.textContent='Редактирование сейчас недоступно. Проверьте статус сохранения.';
        return;
      }
      const submit=form.querySelector('[type="submit"]');
      submit.disabled=true;
      error.textContent='';
      try{
        const state=getState();
        const next=save(state,Object.fromEntries(new FormData(form)));
        if(next!==state)await commit(next);
        dialog.close();
        afterSave();
        if(next!==state&&isFullySaved())toast(message);
      }catch(err){
        error.textContent=err.message;
      }finally{
        submit.disabled=false;
      }
    };
  }

  onSave(personForm,personEditor,(state,input)=>{
    const bank=state.banks.find(item=>item.id===personBankId);
    if(!bank)throw Error('Банк не найден.');
    return saveBank(state,{id:bank.id,name:bank.name,representatives:[...bank.representatives,input]});
  },'Контактное лицо добавлено',()=>showDetails(personBankId));
  onSave(bankForm,bankEditor,(state,input)=>{
    const representatives=[...representativeEditor.querySelectorAll('[data-bank-representative]')].map(row=>
      Object.fromEntries(BANK_REPRESENTATIVE_FIELDS.map(([key])=>[key,row.querySelector(`[name="representative-${key}"]`).value])));
    const profile=Object.fromEntries(BANK_PROFILE_FIELDS.map(([key])=>[key,input[key]]));
    return saveBank(state,{id:editedBankId,name:input.bankName,...profile,statusDate:input.statusDate,ownerId:input.ownerId,representatives});
  },'Банк сохранён',()=>{
    if(editedBankId)showDetails(editedBankId);
  });
  onSave(contactForm,contactEditor,(state,input)=>{
    const contactedByIds=new FormData(contactForm).getAll('contactedByIds');
    const legacy=state.bankContacts.find(item=>item.id===editedContactId);
    if(!contactedByIds.length&&(!legacy||legacy.contactedByIds)){
      document.getElementById('bank-staff').open=true;
      staffOptions.querySelector('input')?.focus();
      throw Error('Выберите одного или нескольких сотрудников.');
    }
    return saveBankContact(state,{...input,id:editedContactId,bankId:contactBankId,
      contactedByIds:contactedByIds.length?contactedByIds:undefined});
  },'Контакт сохранён',()=>{
    if(details.open)showDetails(contactBankId);
  });
  document.getElementById('new-bank').onclick=()=>openBankEditor();
  section.addEventListener('click',event=>{
    const add=event.target.closest('[data-add-bank-contact]');
    if(add){
      if(draft)return toast('Сохраните или отмените правку в открытой ячейке.');
      const bank=getState().banks.find(item=>item.id===add.dataset.addBankContact);
      if(bank)openContactEditor(bank);
      return;
    }
    const bank=event.target.closest('[data-bank]');
    if(bank)showDetails(bank.dataset.bank);
  });
  return {render,hasUnsaved};
}
