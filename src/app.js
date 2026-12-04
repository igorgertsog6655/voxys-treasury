import {teamColors,teamColorStyle} from './team-colors.js?v=1';
import {createFunctionMatrix} from './function-matrix.js?v=matrix-sections-1';
import {createBanksUI} from './banks.js?v=bank-marks-save-1';
import {createTaskOrdering} from './task-ordering.js';
import {createInlineQuestions} from './inline-questions.js?v=action-icons-1';
import {createPeopleUI} from './people.js?v=team-color-menu-1';
import {createKanbanMoves} from './kanban.js?v=move-preview-1';
import {createGitHubUI} from './github-ui.js?v=1';
import {STATUSES,FIELDS,blankState,validateState,hasRecords,saveTask,addComment,today,overdue,safeLink} from './model.js';
import {encodeWorkbook,decodeWorkbook} from './workbook.js?v=bank-marks-save-2';
import {icon,hydrateIcons} from './icons.js';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nightMode=$('#night-mode');
nightMode.checked=document.documentElement.dataset.theme==='dark';
nightMode.addEventListener('change',()=>{
  const theme=nightMode.checked?'dark':'light';
  document.documentElement.dataset.theme=theme;
  try{localStorage.setItem('voxys.theme',theme);}catch{}
});
const KEY='voxys.treasury.v1';let state=blankState(),rawAtLoad=localStorage.getItem(KEY),conflict=false;
try{if(rawAtLoad)state=validateState(JSON.parse(rawAtLoad));}catch(e){conflict=true;setTimeout(()=>toast('Не удалось прочитать сохранённые данные. Не очищайте браузер: сохраните резервную копию через инструменты браузера.'),200);}
let sortMode=localStorage.getItem('voxys.taskSort')||'manual';
let showLastComment=localStorage.getItem('voxys.showTaskLastComment')==='true';
let view='table',handle=null,baseline=null,syncedRevision=-1,copyRevision=-1,busy=false,selectedId=null,toastTimer;
let remoteStore=null,remoteRevision=-1,remoteError='',githubConnectionIssue='',githubUI=null;
const formatDate=s=>s?new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(s+'T12:00:00Z')):'Уточнить';
const formatTime=s=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Novosibirsk',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',year:'numeric'}).format(new Date(s));
const initials=s=>s.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
const statusBadge=t=>`<span class="status s${STATUSES.indexOf(t.status)}">${esc(t.status)}</span>`;
const person=s=>`<span class="person"><span class="mini-avatar">${esc(initials(s))}</span><span>${esc(s)}</span></span>`;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),6500);}
function renderSidebarSync() {
  const panel=$('#sidebar-sync');
  if(!panel)return;
  const refreshing=!!githubUI?.isWorking();
  const pending=localStorage.getItem('voxys.github.dirty')==='1';
  const warning=conflict||!!githubConnectionIssue||!!remoteError||pending;
  let message='В этом браузере открыта локальная копия.';
  if(conflict)message='Реестр изменён в другой вкладке. Обновите страницу.';
  else if(refreshing)message='Загрузка с GitHub…';
  else if(githubConnectionIssue||remoteError)message=githubConnectionIssue||remoteError;
  else if(pending)message='Есть правки, не записанные на GitHub.';
  else if(remoteStore)message='Рабочая книга подключена';
  else if(handle)message='Подключён локальный XLSX.';
  $('#sidebar-sync-status').textContent=message;
  $('#sidebar-sync-refresh').disabled=refreshing||busy||conflict;
  const retry=$('#sidebar-sync-retry');
  retry.hidden=!(remoteStore?remoteRevision!==state.revision:handle&&syncedRevision!==state.revision);
  retry.disabled=refreshing||busy||conflict;
  $('#sidebar-sync-connect').hidden=!githubConnectionIssue||!!remoteStore||conflict;
  panel.dataset.warning=String(warning);
  panel.hidden=false;
}
function fileStatus(error=''){
  if(remoteStore&&error)remoteError=error;
  renderSidebarSync();
  $('#new-bank').disabled=!canEditRecords();
  for(const el of ['#connect-file','#import-file'])$(el).disabled=!!remoteStore||busy||!!githubUI?.isWorking();
  if(remoteStore){if(error)remoteError=error;$('#file-title').textContent=remoteStore.config.repository+' / '+remoteStore.config.path;$('#file-status').textContent=remoteError||(remoteRevision===state.revision?'Сохранено на GitHub':'Есть изменения, не записанные на GitHub');$('#file-warning').textContent=conflict?'Локальная копия изменена в другой вкладке. Обновите страницу после сохранения резервной копии.':remoteError||'Рабочий XLSX хранится в закрытом репозитории GitHub. Изменения сохраняются автоматически; «Скачать XLSX» создаёт отдельную копию.';$('#file-warning').classList.toggle('error',!!remoteError||conflict);$('#new-task').disabled=conflict||busy||!!githubUI?.isWorking();return;}
  $('#file-title').textContent=handle?handle.name:'Единый файл учёта';
  $('#file-status').textContent=error|| (handle?(syncedRevision===state.revision?'Сохранено в XLSX · '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'Есть изменения, не записанные в XLSX'):'Локальная копия в браузере · XLSX не подключён');
  $('#file-warning').textContent=conflict?'Данные изменены в другой вкладке или не удалось прочитать локальную копию. Скачайте резервную копию и обновите страницу.':error|| (handle?'Изменения автоматически записываются в подключённый файл. Для передачи можно скачать отдельную копию.':'Записи хранятся только в этом браузере. Для переноса между браузерами откройте XLSX. Чтобы сохранить изменения в файл, подключите XLSX.');
  $('#file-warning').classList.toggle('error',!!error||conflict);$('#new-task').disabled=conflict||busy||!!githubUI?.isWorking();
}
function storageCommit(next){if(conflict||localStorage.getItem(KEY)!==rawAtLoad)throw Error('Данные изменились в другой вкладке. Скачайте копию и обновите страницу.');const raw=JSON.stringify(next);localStorage.setItem('voxys.github.dirty','1');localStorage.setItem(KEY,raw);rawAtLoad=raw;state=next;}
async function writeConnected(){
  if(remoteStore){await remoteStore.save(encodeWorkbook(state));remoteRevision=state.revision;remoteError='';localStorage.removeItem('voxys.github.dirty');return;}
  if(!handle)return;
  const f=await handle.getFile();if(baseline&&(f.lastModified!==baseline.lastModified||f.size!==baseline.size))throw Error('Файл изменён вне приложения. Автозапись остановлена. Скачайте текущую копию, затем откройте изменённый файл.');
  const bytes=encodeWorkbook(state);const stream=await handle.createWritable();try{await stream.write(bytes);await stream.close();}catch(e){try{await stream.abort();}catch{}throw e;}const saved=await handle.getFile();baseline={lastModified:saved.lastModified,size:saved.size};syncedRevision=state.revision;
}
async function commit(next){
  if(busy||githubUI?.isWorking())throw Error('Дождитесь завершения сохранения.');busy=true;fileStatus();
  try{const perform=()=>storageCommit(next);if(navigator.locks)await navigator.locks.request(KEY,perform);else perform();render();try{await writeConnected();fileStatus();}catch(e){fileStatus(e.message);toast('В браузере сохранено, но XLSX не обновлён: '+e.message);}}finally{busy=false;fileStatus($('#file-warning').classList.contains('error')&&!conflict?$('#file-warning').textContent:'');}
}
const hideCompleted=$('#hide-completed');
const kanbanCompact=$('#kanban-compact');
kanbanCompact.checked=true;
kanbanCompact.onchange=renderList;
function filteredTasks(){
  const excludeCompleted=view==='table'&&hideCompleted.checked;
  const q=$('#search').value.toLocaleLowerCase('ru'),status=$('#filter-status').value,owner=$('#filter-owner').value,due=$('#filter-due').value;const week=new Date(today()+'T12:00:00Z');week.setUTCDate(week.getUTCDate()+6);const end=week.toISOString().slice(0,10);return state.tasks.filter(t=>(!excludeCompleted||t.status!=='Завершена')&&(!q||[t.title,t.description,t.questions,t.stage,t.nextStep,t.owner,t.holder].join(' ').toLocaleLowerCase('ru').includes(q))&&(!status||t.status===status)&&(!owner||t.owner===owner)&&(!due||(due==='overdue'?overdue(t):t.status!=='Завершена'&&t.due>=today()&&t.due<=end))).sort(sortMode==='manual'?(a,b)=>a.sortOrder-b.sortOrder:(a,b)=>(a.status==='Завершена')-(b.status==='Завершена')||(a.due||'9999-12-31').localeCompare(b.due||'9999-12-31')||a.createdAt.localeCompare(b.createdAt));}
function renderStats(){const defs=[['Всего задач',state.tasks.length,'tasks','all','В реестре',''],['Бэклог',state.tasks.filter(t=>t.status==='Бэклог').length,'list','Бэклог','Запланированы',''],['В работе',state.tasks.filter(t=>t.status==='В работе').length,'clock','В работе','На исполнении','work'],['Завершены',state.tasks.filter(t=>t.status==='Завершена').length,'check','Завершена','Результат зафиксирован','done'],['Просрочены',state.tasks.filter(overdue).length,'alert','late','Требуют внимания','late']];$('#stats').innerHTML=defs.map(([label,n,i,key,hint,cls])=>`<button class="stat ${cls} ${($('#filter-status').value===key||(key==='late'&&$('#filter-due').value==='overdue'))?'selected':''}" data-stat="${key}"><span class="stat-top">${label}<span class="stat-symbol">${icon(i)}</span></span><span class="number">${n}</span><span class="hint">${hint}</span></button>`).join('');}
function taskMeta(t){const count=state.comments.filter(c=>c.taskId===t.id).length;return `<span class="task-meta"><span><i class="priority-dot ${t.priority==='Высокий'?'high':''}"></i>${esc(t.priority)}</span>${count?`<span>${count} комм.</span>`:''}${t.links.length?`<span>${t.links.length} ссыл.</span>`:''}</span>`;}
const taskRegistryControls=$('#task-registry-controls');
const taskRegistryList=$('#task-list');
let taskHeaderFrame=0;
const taskHeadingOffsets=new WeakMap();

function pinTaskHeadings(){
  taskHeaderFrame=0;
  if(!taskRegistryList.getClientRects().length)return;
  const controlsBottom=taskRegistryControls.getBoundingClientRect().bottom;
  const headings=taskRegistryList.querySelectorAll('.task-table thead, .board-heading');
  const offsets=[...headings].map(heading=>{
    const bounds=heading.getBoundingClientRect();
    const top=bounds.top-(taskHeadingOffsets.get(heading)||0);
    const bottom=heading.parentElement.getBoundingClientRect().bottom;
    return Math.max(0,Math.min(controlsBottom-top,bottom-top-bounds.height));
  });
  headings.forEach((heading,index)=>{
    const offset=offsets[index];
    if(offset===(taskHeadingOffsets.get(heading)||0))return;
    heading.style.transform=offset?`translateY(${offset}px)`:'';
    taskHeadingOffsets.set(heading,offset);
  });
}

function scheduleTaskHeadings(){
  if(!taskHeaderFrame)taskHeaderFrame=requestAnimationFrame(pinTaskHeadings);
}

const taskHeaderObserver=new ResizeObserver(scheduleTaskHeadings);
taskHeaderObserver.observe(taskRegistryControls);
taskHeaderObserver.observe(taskRegistryList);
window.addEventListener('scroll',scheduleTaskHeadings,{passive:true});

function renderList(){
  kanbanCompact.closest('label').hidden=view!=='board';
  scheduleTaskHeadings();
  hideCompleted.closest('label').hidden=view!=='table';
  if(view==='table'&&$('#filter-status').value==='Завершена')hideCompleted.checked=false;
  $('#show-task-last-comment').closest('label').hidden=view!=='table';const tasks=filteredTasks();$('#record-count').textContent=`Показано ${tasks.length} из ${state.tasks.length}`;if(!tasks.length){$('#task-list').innerHTML=`<div class="empty"><div class="empty-icon">${icon(state.tasks.length?'search':'tasks')}</div><h3>${state.tasks.length?'Задачи не найдены':'В этом браузере задачи ещё не загружены'}</h3><p>${state.tasks.length?'Попробуйте изменить запрос или сбросить фильтры.':'Подключите рабочий XLSX на GitHub — задачи будут загружаться автоматически. Для первоначального переноса можно открыть локальный XLSX.'}</p><button class="${state.tasks.length?'':'primary'}" id="empty-action">${icon(state.tasks.length?'reset':'plus')}${state.tasks.length?'Сбросить фильтры':'Загрузить задачи'}</button></div>`;$('#empty-action').onclick=()=>state.tasks.length?resetFilters():$('#github-connect').click();return;}
    const latestComments=new Map();
    for(const comment of state.comments){
      const previous=latestComments.get(comment.taskId);
      if(!previous||Date.parse(comment.at)>=Date.parse(previous.at))latestComments.set(comment.taskId,comment);
    }
    const colorFor=teamColors(state.people);
    const taskColorStyle=task=>{
      const holder=colorFor(task.holderId,task.holder);
      const owner=colorFor(task.ownerId,task.owner);
      return teamColorStyle(latestComments.has(task.id)?holder||owner:owner||holder);
    };
    const commentPreview=id=>{
      const comment=latestComments.get(id);
      return comment?`<span class="board-last-comment"><span class="board-comment-label">Последний комментарий</span><span class="board-comment-label">${esc(comment.author)} · <time datetime="${esc(comment.at)}" style="display:inline">${formatTime(comment.at)}</time></span><span class="board-comment-text">${esc(comment.text)}</span></span>`:'';
    };
  if(view==='board'){
    const compact=kanbanCompact.checked;
    const taskList=$('#task-list');
    const scrollLeft=taskList.querySelector('.board')?.scrollLeft||0;
    const columns=new Map(STATUSES.map(status=>[status,[]]));
    for(const task of tasks)columns.get(kanbanMoves.statusFor(task)).push(task);
    taskList.innerHTML=`<p class="board-help">Перетащите карточку в другую колонку или нажмите «Переместить».</p>
      <div class="board">${[...columns].map(([status,cards])=>`
        <section class="board-column" data-kanban-status="${esc(status)}">
          <div class="board-heading">${statusBadge({status})}<span>${cards.length}</span></div>
          ${cards.map(t=>`
            <article class="board-card${compact?' board-card-compact':''}"${taskColorStyle(t)} draggable="true" data-kanban-card="${esc(t.id)}" data-kanban-source="${esc(t.status)}">
              ${compact?'':`<div class="board-card-heading"><span class="task-id">${esc(t.id.slice(0,8).toUpperCase())}</span><span class="board-grip" title="Перетащить карточку" aria-hidden="true">⋮⋮</span></div>`}
              <button type="button" class="board-card-open" data-task="${esc(t.id)}">
                <strong>${esc(t.title)}</strong>${person(t.holder)}
                ${compact?'':`<span class="muted board-card-stage">${esc(t.stage||'Этап не указан')}</span>`}
                <span class="due ${overdue(t)?'late':''}">${formatDate(t.due)}${!compact&&overdue(t)?' · Просрочена':''}</span>
                ${compact?'':taskMeta(t)+commentPreview(t.id)}
              </button>
              <button type="button" class="subtle board-move" data-kanban-move="${esc(t.id)}" aria-label="Переместить задачу: ${esc(t.title)}">Переместить</button>
            </article>`).join('')||'<div class="board-empty">Нет задач</div>'}
        </section>`).join('')}</div>`;
    taskList.querySelector('.board').scrollLeft=scrollLeft;
    return;
  }
  $('#task-list').innerHTML=`<div class="table-scroll"><table class="task-table ${showLastComment?'has-last-comment':''}"><thead><tr><th>Задача</th>${showLastComment?'<th>Последний комментарий</th>':''}<th>Срок</th><th>Ответственный</th><th>Статус</th><th>У кого сейчас / этап</th><th></th></tr></thead><tbody>${tasks.map(t=>`<tr data-task-row="${esc(t.id)}"${taskColorStyle(t)}><td><div class="task-name-wrap"><span class="task-drag-handle" role="button" tabindex="0" data-drag-task="${esc(t.id)}" draggable="${sortMode==='manual'}" title="Перетащить для смены приоритета · Alt+↑/↓" aria-label="Изменить порядок задачи ${esc(t.title)}">⋮⋮</span><div><span class="task-id">${esc(t.id.slice(0,8).toUpperCase())}</span><button class="task-title" data-task="${esc(t.id)}">${esc(t.title)}</button>${taskMeta(t)}</div></div></td>${showLastComment?`<td class="task-last-comment">${commentPreview(t.id)||'<span class="muted">Комментариев пока нет</span>'}</td>`:''}<td><span class="due ${overdue(t)?'late':''}">${formatDate(t.due)}</span>${overdue(t)?'<span class="muted" style="color:#bc7770">Просрочена</span>':''}</td><td>${person(t.owner)}</td><td>${statusBadge(t)}</td><td>${esc(t.holder)}<span class="muted">${esc(t.stage||'Этап не указан')}</span></td><td><button class="icon-button row-menu" data-edit="${esc(t.id)}" aria-label="Редактировать задачу" title="Редактировать">${icon('edit')}</button></td></tr>`).join('')}</tbody></table></div>`;
}
function renderNavigationCounts() {
  const counts={
    '#nav-count':state.tasks.length,
    '#nav-people-count':state.people.length,
    '#nav-banks-count':state.banks.length,
    '#nav-functions-count':state.treasuryFunctions.length
  };
  for(const [selector,count] of Object.entries(counts)){
    const badge=$(selector);
    if(badge)badge.textContent=count;
  }
}
function render(){renderNavigationCounts();peopleUI.render();banksUI.render();functionMatrix.render();const selected=$('#filter-owner').value;const owners=[...new Set(state.tasks.map(t=>t.owner))].sort((a,b)=>a.localeCompare(b,'ru'));$('#filter-owner').innerHTML='<option value="">Все ответственные</option>'+owners.map(o=>`<option ${o===selected?'selected':''}>${esc(o)}</option>`).join('');$('#people').innerHTML=[...new Set(state.tasks.flatMap(t=>[t.owner,t.holder]))].map(o=>`<option value="${esc(o)}">`).join('');renderStats();renderList();fileStatus();}
function resetFilters(){hideCompleted.checked=false;$('#search').value='';$('#filter-status').value='';$('#filter-owner').value='';$('#filter-due').value='';renderStats();renderList();}
function openEditor(id){if(conflict||busy||githubUI?.isWorking())return toast('Редактирование недоступно. Проверьте сообщение о сохранении.');const t=state.tasks.find(t=>t.id===id),form=$('#task-form');form.reset();$('#form-error').textContent='';$('#editor-title').textContent=t?'Редактирование задачи':'Новая задача';for(const k of ['id',...Object.keys(FIELDS).filter(k=>k!=='completedAt')])form.elements[k].value=t?.[k]??(k==='status'?'Бэклог':k==='priority'?'Обычный':'');form.elements.links.value=t?.links.join('\n')||'';form.elements.author.value=localStorage.getItem('voxys.author')||'Игорь Герцог';peopleUI.fill(form,t);$('#editor').showModal();form.elements.title.focus();}
function openDetails(id){const t=state.tasks.find(t=>t.id===id);if(!t)return;selectedId=id;const comments=state.comments.filter(c=>c.taskId===id).sort((a,b)=>a.at.localeCompare(b.at)),history=state.history.filter(h=>h.taskId===id).sort((a,b)=>b.at.localeCompare(a.at));
  $('#detail-content').innerHTML=`<div class="dialog-head"><div class="detail-title-wrap"><div class="eyebrow">ЗАДАЧА ${esc(t.id.slice(0,8).toUpperCase())}</div><h2 id="detail-title">${esc(t.title)}</h2></div><button class="icon-button" data-close="details" aria-label="Закрыть">${icon('close')}</button></div><div class="dialog-body"><div class="detail-status">${statusBadge(t)}<button type="button" class="icon-button action-icon" id="edit-detail" title="Редактировать задачу" aria-label="Редактировать задачу">${icon('edit')}</button></div><dl class="detail-grid"><div><dt>Срок</dt><dd>${formatDate(t.due)}${overdue(t)?' · Просрочена':''}</dd></div><div><dt>Приоритет</dt><dd>${esc(t.priority)}</dd></div><div><dt>Основной ответственный</dt><dd>${person(t.owner)}</dd></div><div><dt>У кого сейчас</dt><dd>${person(t.holder)}</dd></div><div><dt>Текущий этап</dt><dd>${esc(t.stage||'Не указан')}</dd></div><div><dt>Следующий шаг</dt><dd>${esc(t.nextStep||'Не указан')}</dd></div></dl>${t.description?`<section class="detail-section"><h3>Описание и пояснения</h3><p>${esc(t.description)}</p></section>`:''}<section class="detail-section"><h3>Вопросы для уточнения</h3><p>${esc(t.questions)||'Вопросы пока не добавлены'}</p></section><section class="detail-section"><h3>Результаты <span class="muted">${t.links.length} ссылок</span></h3><div class="detail-links">${t.links.map((l,i)=>`<a href="${esc(safeLink(l))}" target="_blank" rel="noopener noreferrer">${icon('link')} ${esc(l)}</a>`).join('')||'<p class="muted">Ссылки пока не добавлены</p>'}</div></section><section class="detail-section"><details class="history"><summary>История изменений <span>${history.length} записей ▾</span></summary>${history.map(h=>`<div class="history-item"><small>${formatTime(h.at)} · ${esc(h.author)}</small><strong>${esc(h.field)}</strong><p>${h.before?`<del>${esc(h.before)}</del><br>→ `:''}${esc(h.after)||'Значение удалено'}</p></div>`).join('')}</details></section><section class="detail-section"><h3>Комментарии <span style="color:#a2a9b3">${comments.length}</span></h3>${comments.map(c=>`<article class="comment"><div class="comment-header"><strong>${esc(c.author)}</strong><time>${formatTime(c.at)}</time></div><p>${esc(c.text)}</p></article>`).join('')||'<p class="muted">Уточнения и договорённости появятся здесь.</p>'}<form id="comment-form" class="comment-form"><label>Автор<input name="author" required maxlength="120" value="${esc(localStorage.getItem('voxys.author')||'Игорь Герцог')}"></label><label>Новый комментарий<textarea name="text" required maxlength="15000" rows="3" placeholder="Добавьте пояснение или договорённость…"></textarea></label><p id="comment-error" class="form-error" role="alert"></p><button class="primary" type="submit">Добавить комментарий</button></form></section><p class="muted" style="margin-top:22px">Создана ${formatTime(t.createdAt)} · Время Новосибирска</p></div>`;
  $('#edit-detail').onclick=()=>{$('#details').close();openEditor(id);};$('#comment-form').onsubmit=async e=>{e.preventDefault();const f=e.target;try{await commit(addComment(state,id,f.elements.author.value,f.elements.text.value));localStorage.setItem('voxys.author',f.elements.author.value);openDetails(id);toast('Комментарий добавлен');}catch(err){$('#comment-error').textContent=err.message;}};if(!$('#details').open)$('#details').showModal();
}
async function download(){try{const name='VOXYS_treasury_tasks.xlsx';let target;if(window.showSaveFilePicker)target=await window.showSaveFilePicker({suggestedName:name,types:[{description:'Копия книги Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]});const bytes=encodeWorkbook(state);if(target){const stream=await target.createWritable();try{await stream.write(bytes);await stream.close();}catch(e){try{await stream.abort();}catch{}throw e;}toast('Копия XLSX сохранена в выбранную папку.');}else{const blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);toast('Копия XLSX передана браузеру. Папка сохранения определяется его настройками.');}copyRevision=state.revision;}catch(e){if(e.name!=='AbortError')toast('Не удалось сохранить копию XLSX: '+e.message);}}
async function replaceFromFile(file,newHandle=null){if(file.size>20*1024*1024)throw Error('Файл слишком большой. Максимум 20 МБ.');const next=decodeWorkbook(await file.arrayBuffer());if(hasRecords(state)&&!confirm(`Открыть «${file.name}»? Текущий реестр будет заменён. Если он нужен, сначала нажмите «Отмена» и скачайте XLSX.`))return false;await commitImport(next);handle=newHandle;baseline=newHandle?{lastModified:file.lastModified,size:file.size}:null;syncedRevision=newHandle?state.revision:-1;copyRevision=state.revision;resetFilters();render();toast(`Открыто задач: ${next.tasks.length}. История и комментарии восстановлены.`);return true;}
async function commitImport(next){if(busy||conflict)throw Error('Редактирование недоступно. Обновите страницу после скачивания копии.');const perform=()=>storageCommit(next);if(navigator.locks)await navigator.locks.request(KEY,perform);else perform();}
$('#task-form').onsubmit=async e=>{e.preventDefault();const f=e.target;try{const input=Object.fromEntries(['id',...Object.keys(FIELDS).filter(k=>k!=='completedAt')].map(k=>[k,f.elements[k].value.trim()]));Object.assign(input,peopleUI.assignments(f));input.links=f.elements.links.value.split(/\n/).map(l=>l.trim()).filter(Boolean);const next=saveTask(state,input,f.elements.author.value,f.elements.comment.value);await commit(next);localStorage.setItem('voxys.author',f.elements.author.value);$('#editor').close();toast('Задача сохранена');}catch(err){$('#form-error').textContent=err.message;}};
$('#new-task').onclick=()=>openEditor();$('#reset-filters').onclick=resetFilters;$('#export-file').onclick=download;
$('#connect-file').onclick=async()=>{if(busy||conflict)return toast('Подключение недоступно. Проверьте сообщение о сохранении.');if(!window.showSaveFilePicker)return toast('Автозапись доступна в Chrome и Edge. Используйте «Скачать XLSX» и «Открыть XLSX».');try{const candidate=await window.showSaveFilePicker({suggestedName:'VOXYS_treasury_tasks.xlsx',types:[{description:'Книга Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]});const existing=await candidate.getFile();if(existing.size>0){toast('Чтобы не перезаписать существующие данные, откройте этот файл кнопкой «Открыть XLSX» или выберите новое имя.');return;}handle=candidate;baseline={size:existing.size,lastModified:existing.lastModified};busy=true;await writeConnected();toast('Файл подключён. Все следующие изменения будут сохраняться в XLSX.');fileStatus();}catch(e){if(e.name!=='AbortError'){fileStatus('Файл не подключён или не сохранён: '+e.message);toast(e.message);}}finally{busy=false;fileStatus($('#file-warning').classList.contains('error')?$('#file-warning').textContent:'');}};
$('#import-file').onclick=async()=>{if(busy||conflict)return toast('Открытие недоступно. Сохраните копию и обновите страницу.');if(!window.showOpenFilePicker)return $('#file-input').click();try{const [h]=await window.showOpenFilePicker({types:[{description:'Книга Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}],multiple:false});await replaceFromFile(await h.getFile(),h);}catch(e){if(e.name!=='AbortError')toast('Не удалось открыть XLSX: '+e.message);}};
$('#file-input').onchange=async e=>{try{if(e.target.files[0])await replaceFromFile(e.target.files[0]);}catch(err){toast('Не удалось открыть XLSX: '+err.message);}finally{e.target.value='';}};
document.addEventListener('click',e=>{const close=e.target.closest('[data-close]');if(close)return document.getElementById(close.dataset.close).close();const task=e.target.closest('[data-task]');if(task)return openDetails(task.dataset.task);const edit=e.target.closest('[data-edit]');if(edit)return openEditor(edit.dataset.edit);const stat=e.target.closest('[data-stat]');if(stat){$('#filter-status').value=STATUSES.includes(stat.dataset.stat)?stat.dataset.stat:'';$('#filter-due').value=stat.dataset.stat==='late'?'overdue':'';renderStats();renderList();}const tab=e.target.closest('[data-view]');if(tab){view=tab.dataset.view;document.querySelectorAll('[data-view]').forEach(t=>t.classList.toggle('active',t===tab));renderList();}});
for(const el of ['#search','#filter-status','#filter-owner','#filter-due'])$(el).addEventListener(el==='#search'?'input':'change',()=>{renderStats();renderList();});
window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null){conflict=true;handle=null;fileStatus();toast('Реестр изменился в другой вкладке. Скачайте копию и обновите страницу.');}});
window.addEventListener('beforeunload',e=>{if(inlineQuestions.hasUnsaved()||banksUI.hasUnsaved()){e.preventDefault();e.returnValue='';return;}if((remoteStore?remoteRevision!==state.revision:handle?syncedRevision!==state.revision:copyRevision!==state.revision)&&hasRecords(state)){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){renderStats();renderList();}});
$('#today').textContent=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Novosibirsk',day:'numeric',month:'long',year:'numeric'}).format(new Date());
for(const el of ['#filter-status','#edit-status'])$(el).insertAdjacentHTML('beforeend',STATUSES.map(s=>`<option>${s}</option>`).join(''));
const inlineQuestions=createInlineQuestions({getState:()=>state,commit,canEdit:()=>!busy&&!conflict&&!githubUI?.isWorking(),refresh:renderList,toast,isFullySaved:()=>remoteStore?remoteRevision===state.revision:handle?syncedRevision===state.revision:true});
const canEditRecords=()=>!busy&&!conflict&&!githubUI?.isWorking();
const banksUI=createBanksUI({getState:()=>state,commit,canEdit:canEditRecords,isFullySaved:()=>remoteStore?remoteRevision===state.revision:handle?syncedRevision===state.revision:true,toast,esc,formatDate,icon});
const functionMatrix=createFunctionMatrix({
  getState:()=>state,commit,canEdit:canEditRecords,toast,esc,icon,
  isFullySaved:()=>remoteStore?remoteRevision===state.revision:handle?syncedRevision===state.revision:true
});
const peopleUI=createPeopleUI({getState:()=>state,commit,toast,canEdit:()=>!busy&&!conflict&&!githubUI?.isWorking()});
githubUI=createGitHubUI({getState:()=>state,encode:encodeWorkbook,decode:decodeWorkbook,replaceLocal:commitImport,setRemote:store=>{remoteStore=store;remoteRevision=store?state.revision:-1;remoteError='';githubConnectionIssue='';handle=null;baseline=null;},canEdit:()=>!busy&&!conflict,toast,refresh:(error='')=>{if(error)githubConnectionIssue=error;render();if(error)fileStatus(error);},hasUnsynced:()=>localStorage.getItem('voxys.github.dirty')==='1'});
$('#sidebar-sync-refresh')?.addEventListener('click',()=>githubUI.refreshFromGitHub());
$('#sidebar-sync-retry').addEventListener('click',async()=>{
  if(!canEditRecords()||(!remoteStore&&!handle)||banksUI.hasUnsaved())return;
  busy=true;
  fileStatus();
  let error='';
  try{
    await writeConnected();
    toast('Изменения сохранены в XLSX.');
  }catch(err){
    error=err.message;
    toast('XLSX не обновлён: '+error);
  }finally{
    busy=false;
    fileStatus(error);
  }
});
$('#sidebar-sync-connect')?.addEventListener('click',()=>githubUI.open());
hideCompleted.onchange=()=>{
  if(hideCompleted.checked&&$('#filter-status').value==='Завершена')$('#filter-status').value='';
  renderStats();
  renderList();
};
$('#show-task-last-comment').checked=showLastComment;
$('#show-task-last-comment').onchange=e=>{showLastComment=e.target.checked;localStorage.setItem('voxys.showTaskLastComment',String(showLastComment));renderList();};
$('#task-sort').value=sortMode;
$('#task-sort').onchange=e=>{sortMode=e.target.value;localStorage.setItem('voxys.taskSort',sortMode);renderList();};
const kanbanMoves=createKanbanMoves({
  root:$('#task-list'),getState:()=>state,commit,canEdit:canEditRecords,peopleUI,toast,esc,refresh:renderList,
  isFullySaved:()=>remoteStore?remoteRevision===state.revision:handle?syncedRevision===state.revision:true
});
createTaskOrdering({getState:()=>state,commit,canEdit:()=>!busy&&!conflict&&!githubUI?.isWorking(),isManual:()=>sortMode==='manual',toast,isFullySaved:()=>remoteStore?remoteRevision===state.revision:handle?syncedRevision===state.revision:true});
function showWorkspaceSection() {
  const links=[...document.querySelectorAll('.section-nav [data-section-label]')];
  const current=links.find(link=>link.hash===location.hash)||links[0];
  if(!current)return;

  for(const link of links){
    const selected=link===current;
    const panel=document.getElementById(link.hash.slice(1));
    if(panel)panel.hidden=!selected;
    link.classList.toggle('active',selected);
    if(selected)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('#section-breadcrumb').textContent=current.dataset.sectionLabel;
}
showWorkspaceSection();
window.addEventListener('hashchange',()=>{
  showWorkspaceSection();
  window.scrollTo(0,0);
});
hydrateIcons();render();
githubUI.restore().then(()=>{
  let lastRefresh=Date.now();
  const refreshOnReturn=()=>{
    if(document.hidden||handle||!canEditRecords()||document.querySelector('dialog[open]')||inlineQuestions.hasUnsaved()||banksUI.hasUnsaved())return;
    if(Date.now()-lastRefresh<5000)return;
    lastRefresh=Date.now();
    void githubUI.refreshFromGitHub({automatic:true});
  };
  document.addEventListener('visibilitychange',refreshOnReturn);
  window.addEventListener('focus',refreshOnReturn);
});
