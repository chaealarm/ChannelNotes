import "./style.css";
import { Browser, Call, Events } from "/wails/runtime.js";
import { mountWindowChrome } from "./windowChrome.js";
import { installImeAnchorGuard, requestImeAnchor } from "./imeAnchor.js";
const apiObject=new Proxy({}, {get:(_,method)=>(...args)=>Call.ByName(`main.App.${String(method)}`,...args)});
const api = () => apiObject,
  $ = (s) => document.querySelector(s),
  id = () => Date.now().toString() + Math.random().toString(16).slice(2),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>\"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
let store = { groups: [], channels: [], lastGroupId: "", lastChannelId: "", lastNoteId: "", theme: "dark", limitTabs: false, maxTabs: 5, tabLimitPolicy: "oldest" },
  saveTimer,
  dirty = false,
  selectedImage = null,
  notesCollapsed = false,
  selectMode = false,
  selectedNotes = new Set(),
  askResolve = null;
let closeHandlerRegistered=false;
let dragItem=null, suppressClickUntil=0;
let tabDragId="", savedEditorRange=null;
const detachedTabs=new Set();
const tabOpenSeq=new Map();
let tabOpenSeqNext=0;
const channel = () =>
    store.channels.find((c) => c.id === store.lastChannelId) ||
    store.channels[0],
  group = () => store.groups.find((g) => g.id === store.lastGroupId) || store.groups[0],
  visibleChannels = () => store.channels.filter((c) => c.groupId === store.lastGroupId),
  allNotes = () => (channel()?.categories || []).flatMap((g) => g.notes || []),
  category = () =>
    channel()?.categories.find((g) => g.id === store.lastCategoryId) ||
    channel()?.categories[0],
  note = () =>
    allNotes().find((n) => n.id === store.lastNoteId) || allNotes()[0];
const newNote = () => ({
  id: id(),
  title: "새 메모",
  name: "새 메모",
  titleLinked: true,
  content: "<p></p>",
  contentLoaded: true,
});
function withoutLegacyTitle(content,title){const box=document.createElement("div");box.innerHTML=content||"";const first=box.firstElementChild;if(first?.tagName==="H1"&&first.textContent.trim()===(title||"").trim())first.remove();return box.innerHTML||"<p></p>"}
$("#app").innerHTML = `<div class="shell"><aside class="rail"><button class="settings-icon" id="openSettings" title="설정"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg></button><div id="channels"></div><button class="round" id="addChannel" title="채널 추가"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></aside><aside class="sidebar"><header><strong id="channelName"></strong></header><div class="section-head"><button id="toggleNotes">⌄ 메모장</button><div><button id="bulkDelete" title="여러 메모 삭제">🗑</button><button id="addNote">＋</button></div></div><div id="bulkBar"><span id="selectedCount">0개 선택</span><button id="deleteSelected">삭제</button><button id="cancelSelect">취소</button></div><div id="notes"></div></aside><main><header class="top"><input id="title"><button id="export">내보내기</button></header><div class="toolbar"><button data-cmd="bold"><b>B</b></button><button data-cmd="italic"><i>I</i></button><button data-cmd="underline"><u>U</u></button><select id="textColor" title="텍스트 색상"><option value="default">기본색</option><option value="red">빨강</option><option value="orange">주황</option><option value="green">초록</option><option value="blue">파랑</option><option value="purple">보라</option></select><select id="font"></select><div class="size-box"><input id="size" type="number" min="6" max="144" value="10"><span>pt</span><div class="size-presets">${[8,9,10,11,12,14,16,18,20,24].map(x=>`<button data-size="${x}">${x}</button>`).join("")}</div></div><button id="image">이미지 삽입</button><div id="imageTools"><input id="imageWidth" type="number" min="5" max="100" value="100"><span>%</span><button data-align="left">왼쪽</button><button data-align="center">가운데</button><button data-align="right">오른쪽</button></div></div><div class="editor-wrap"><div id="editor" contenteditable="true" spellcheck="true"></div><div id="resizeBox"><i data-handle="nw"></i><i data-handle="ne"></i><i data-handle="sw"></i><i data-handle="se"></i></div></div><footer><span id="status">준비됨</span><span>이미지 붙여넣기·드래그 지원</span></footer></main></div><div id="context" class="context-menu"></div><div id="modal" class="modal"><div class="dialog"><header><h2>설정</h2><button id="closeSettings">×</button></header><section><label>테마</label><select id="theme"><option value="system">시스템 설정에 따르기</option><option value="dark">어두운 테마</option><option value="light">밝은 테마</option></select></section><section><h3>데이터 관리</h3><div class="settings-actions"><button id="backup">전체 백업</button><button id="restore">전체 복원</button></div></section></div></div><div id="askModal" class="modal"><div class="dialog ask-dialog"><header><h2 id="askTitle"></h2></header><section><p id="askMessage"></p><input id="askInput"><div class="ask-actions"><button id="askCancel">취소</button><button id="askOK">확인</button></div></section></div></div>`;
mountWindowChrome($("#app"), "main", api());
installImeAnchorGuard();
$("#theme").parentElement.insertAdjacentHTML("afterend", '<section class="program-icon-setting"><label>프로그램 아이콘</label><div class="program-icon-row"><img id="programIconPreview" alt="현재 프로그램 아이콘"><button id="chooseProgramIcon">아이콘 변경</button><button id="resetProgramIcon">기본 아이콘</button></div><small>PNG 파일 · 16~2048픽셀 · 최대 5 MB</small></section>');
api().GetProgramIcon().then(src => { $("#programIconPreview").src = src; }).catch(() => {});
Events.On("program:icon", event => { $("#programIconPreview").src = event.data; });
$("#chooseProgramIcon").onclick = async () => { try { const src = await api().ChooseProgramIcon(); if (src) $("#programIconPreview").src = src; } catch (error) { $("#status").textContent = "아이콘 변경 실패: " + error; } };
$("#resetProgramIcon").onclick = async () => { try { $("#programIconPreview").src = await api().ResetProgramIcon(); } catch (error) { $("#status").textContent = "아이콘 초기화 실패: " + error; } };
$(".program-icon-setting").insertAdjacentHTML("afterend", '<section class="tab-limit-setting"><h3>탭 개수 제한</h3><label class="setting-check"><input id="limitTabs" type="checkbox"> 탭 개수 제한 사용</label><div class="tab-limit-fields"><label>최대 탭 개수<input id="maxTabs" type="number" min="1" max="99" value="5"></label><label>최대 개수에서 추가로 열 때 닫을 탭<select id="tabLimitPolicy"><option value="oldest">먼저 연 탭 닫기</option><option value="newest">나중에 연 탭 닫기</option></select></label></div><p class="setting-help">제한을 켜면 새 탭을 열 때 선택한 기준의 탭이 자동으로 닫히며, 닫히는 탭은 먼저 저장됩니다.</p></section>');
$("#editor").setAttribute("data-file-drop-target", "");
$("#export").textContent = "다른 위치에 저장";
$(".top").insertAdjacentHTML("afterbegin", '<button id="toggleChannelsPane" title="채널 영역 숨기기">☰</button><button id="toggleNotesPane" title="카테고리·메모 영역 숨기기">▤</button>');
$(".top").insertAdjacentHTML("afterend", '<div id="tabs" class="tabs"></div>');
$("#export").insertAdjacentHTML("beforebegin", '<button id="import">불러오기</button>');
$("#import").insertAdjacentHTML("beforebegin", '<button id="manualSave">저장</button>');
$("#manualSave").insertAdjacentHTML("beforebegin", '<button id="openSearch">검색</button>');
$("footer span:last-child").remove();
$("#addNote").title = "카테고리 추가";
$(".settings-actions").insertAdjacentHTML("afterend",'<div class="group-data"><label>그룹 백업·복원</label><select id="groupDataSelect"></select><div><button id="backupGroup">선택 그룹 백업</button><button id="restoreGroup">그룹 복원</button></div></div><section class="webview2-notice"><h3>WebView2 런타임</h3><p>화면 표시에 Microsoft Edge WebView2 런타임을 사용합니다. 런타임이 없는 PC에서는 내장된 Microsoft Edge WebView2 Evergreen 부트스트래퍼가 자동으로 설치됩니다.</p><p>WebView2 런타임은 Microsoft Software License Terms에 따라 제공됩니다.</p><div class="settings-actions"><button id="openWebView2License">WebView2 런타임 약관 보기</button></div></section><section class="license-notice"><h3>오픈소스 라이선스</h3><p>Channel Notes에 사용된 오픈소스 소프트웨어와 라이선스 고지입니다.</p><div class="settings-actions"><button id="openLicenses">라이선스 고지 보기</button></div></section>');
$("#openSettings").insertAdjacentHTML("afterend", '<button class="group-button" id="groupButton" title="그룹 선택"></button>');
document.body.insertAdjacentHTML("beforeend", '<div id="groupPopover" class="group-popover"></div>');
document.body.insertAdjacentHTML("beforeend", '<div id="dragDestinations" class="drag-destinations"></div>');
$("#theme").parentElement.insertAdjacentHTML("beforeend",'<label class="setting-check"><input id="showGroupPopup" type="checkbox"> 실행 시 그룹 선택 팝업 표시</label>');
$("#showGroupPopup").parentElement.insertAdjacentHTML("afterend",'<label class="setting-check"><input id="periodicAutoSave" type="checkbox"> 주기적 자동저장</label><p class="setting-help">끄더라도 화면 전환, 삭제, 수동 저장 및 프로그램 종료 시에는 저장됩니다.</p>');
document.body.insertAdjacentHTML("beforeend",'<div id="startupGroupModal" class="modal"><div class="dialog group-dialog"><header><h2>작업할 그룹 선택</h2></header><section><p>이 창에서 편집할 그룹을 선택하세요.</p><div id="startupGroups"></div></section></div></div><div id="imageEditModal" class="modal"><div class="dialog image-dialog"><header><h2>이미지 편집하기</h2><button id="closeImageEdit">×</button></header><section><div class="crop-stage"><img id="cropImage"></div><div class="zoom-row"><span>▧</span><input id="cropZoom" type="range" min="100" max="400" value="100"><span>▣</span></div><div class="crop-actions"><button id="cropReset">재설정</button><span></span><button id="cropCancel">취소</button><button id="cropApply">적용하기</button></div></section></div></div>');
document.body.insertAdjacentHTML("beforeend",'<div id="searchModal" class="modal"><div class="dialog search-dialog"><header><h2>찾기 및 바꾸기</h2><button id="closeSearch">×</button></header><section><div class="search-form"><label>찾을 내용<input id="searchQuery" autocomplete="off"></label><label>바꿀 내용<input id="replaceText" autocomplete="off"></label><label>검색 범위<select id="searchScope"><option value="note">현재 메모장</option><option value="category">현재 카테고리</option><option value="channel">현재 채널</option><option value="group">현재 그룹</option><option value="all">전체</option></select></label><div class="search-actions"><button id="runSearch">찾기</button><button id="runReplace">범위 내 모두 바꾸기</button></div></div><div id="searchSummary"></div><div id="searchResults"></div></section></div></div>');
function normalize() {
  if (!store.imageInsertWidth || store.imageInsertWidth < 5 || store.imageInsertWidth > 100) store.imageInsertWidth = 100;
  if (!store.groups?.length) store.groups=[{id:id(),name:"기본 그룹"}];
  if (!store.groups.some(g=>g.id===store.lastGroupId)) store.lastGroupId=store.groups[0].id;
  if (!store.channels?.length) {
    store.channels = [{ id:id(), name:"내 채널", image:"", groupId:store.lastGroupId, categories:[{id:id(),name:"메모장",notes:[newNote()]}] }];
    store.lastChannelId = store.channels[0].id;
  }
  store.theme ||= "dark";
  store.limitTabs = store.limitTabs === true;
  store.maxTabs = Math.max(1, Math.min(99, Math.round(+store.maxTabs || 5)));
  store.tabLimitPolicy = store.tabLimitPolicy === "newest" ? "newest" : "oldest";
  for (const c of store.channels) {
    c.image ??= "";
    c.groupId ||= store.groups[0].id;
    if (!c.categories?.length) c.categories = [{ id: id(), name: "메모장", notes: c.notes || [] }];
    delete c.notes;
    for (const g of c.categories) { g.notes ??= []; for (const n of g.notes) { if (!n.name) { n.name=n.title||"제목 없음"; n.titleLinked=true; } n.titleLinked??=true; } }
  }
  if(!visibleChannels().length){const c={id:id(),name:"내 채널",image:"",groupId:store.lastGroupId,categories:[{id:id(),name:"메모장",notes:[newNote()]}]};store.channels.push(c)}
  if(!visibleChannels().some(c=>c.id===store.lastChannelId))store.lastChannelId=visibleChannels()[0].id;
  const c = channel();
  if (!c.categories.length) c.categories=[{id:id(),name:"메모장",notes:[newNote()]}];
  if (!c.categories.some((g)=>g.id===store.lastCategoryId)) store.lastCategoryId=c.categories[0].id;
  if (!allNotes().length) category().notes.push(newNote());
  if (!allNotes().some((n) => n.id === store.lastNoteId)) store.lastNoteId = allNotes()[0].id;
  const groupIDs=new Set(store.channels.filter(c=>c.groupId===store.lastGroupId).flatMap(c=>c.categories.flatMap(g=>g.notes.map(n=>n.id))));
  store.openNoteIds=(store.openNoteIds||[]).filter(nid=>groupIDs.has(nid));
  if(store.lastNoteId&&!store.openNoteIds.includes(store.lastNoteId))store.openNoteIds.push(store.lastNoteId);
  syncTabOpenSeq();
}
function applyTheme() {
  document.documentElement.dataset.theme = store.theme;
  $("#theme").value = store.theme;
  $("#showGroupPopup").checked=store.showGroupPopup!==false;
  $("#periodicAutoSave").checked=store.periodicAutoSave!==false;
  if($("#limitTabs")){
    $("#limitTabs").checked=store.limitTabs===true;
    $("#maxTabs").value=Math.max(1,Math.min(99,Math.round(+store.maxTabs||5)));
    $("#tabLimitPolicy").value=store.tabLimitPolicy==="newest"?"newest":"oldest";
    $("#maxTabs").disabled=store.limitTabs!==true;
    $("#tabLimitPolicy").disabled=store.limitTabs!==true;
  }
}
function render() {
  normalize();
  const c = channel(),
    n = note();
  applyTheme();
  $(".shell").classList.toggle("channels-hidden",store.hideChannels===true);
  $(".shell").classList.toggle("notes-hidden",store.hideNotes===true);
  $("#toggleChannelsPane").classList.toggle("pane-hidden",store.hideChannels===true);
  $("#toggleNotesPane").classList.toggle("pane-hidden",store.hideNotes===true);
  $("#toggleChannelsPane").title=store.hideChannels?"채널 영역 펼치기":"채널 영역 숨기기";
  $("#toggleNotesPane").title=store.hideNotes?"카테고리·메모 영역 펼치기":"카테고리·메모 영역 숨기기";
  $("#groupButton").textContent=group().name.slice(0,3);
  $("#groupButton").title=group().name;
  $("#groupDataSelect").innerHTML=store.groups.map(g=>`<option value="${g.id}" ${g.id===store.lastGroupId?'selected':''}>${esc(g.name)}</option>`).join('');
  $("#channels").innerHTML = visibleChannels()
    .map(
      (x) =>
        `<button class="channel ${x.id === c.id ? "active" : ""}" draggable="true" data-id="${x.id}" title="${esc(x.name)}">${x.image ? `<img src="${x.image}">` : esc(x.name.slice(0, 2))}</button>`,
    )
    .join("");
  $("#channelName").textContent = c.name;
  $("#notes").classList.toggle("collapsed", notesCollapsed);
  $("#toggleNotes").textContent = `${notesCollapsed ? "›" : "⌄"} 카테고리`;
  $("#bulkBar").classList.toggle("show", selectMode);
  $("#selectedCount").textContent = `${selectedNotes.size}개 선택`;
  $("#notes").innerHTML = c.categories.map(g=>`<section class="category ${g.id===store.lastCategoryId?'current':''}" draggable="true" data-category-id="${g.id}"><div class="category-head"><button class="category-name">⌄ ${esc(g.name)}</button><button class="category-add" title="이 카테고리에 메모 추가">＋</button></div><div class="category-notes">${g.notes.map(x=>selectMode?`<label class="note selectable" draggable="false" data-id="${x.id}"><input type="checkbox" ${selectedNotes.has(x.id)?"checked":""}><span>#</span><b>${esc(x.name||x.title)}</b></label>`:`<button class="note ${x.id===n.id?"active":""}" draggable="true" data-id="${x.id}"><span>#</span><b>${esc(x.name||x.title)}</b></button>`).join("")}</div></section>`).join("");
  renderTabs();
  $("#title").value = n.title || "";
  $("#title").disabled=detachedTabs.has(n.id);
  $("#editor").contentEditable=detachedTabs.has(n.id)?"false":"true";
  $(".editor-wrap").classList.toggle("detached-current",detachedTabs.has(n.id));
  if(n.contentLoaded)n.content=withoutLegacyTitle(n.content,n.title);
  const editorHadFocus=document.activeElement===$("#editor");
  $("#editor").innerHTML = n.content || "";
  if(editorHadFocus)requestImeAnchor();
  ensureNoteLoaded(n.id);
  selectedImage = null;
  syncImageSelection();
  document.querySelectorAll(".channel").forEach((b) => {
    b.onclick = () => Date.now() < suppressClickUntil || switchChannel(b.dataset.id);
    b.oncontextmenu = (e) => channelMenu(e, b.dataset.id);
  });
  document.querySelectorAll(".note").forEach((b) => {
    if (selectMode) b.onclick = () => toggleSelected(b.dataset.id);
    else {
      b.onclick = () => Date.now() < suppressClickUntil || switchNote(b.dataset.id);
      b.oncontextmenu = (e) => noteMenu(e, b.dataset.id);
    }
  });
  document.querySelectorAll(".category").forEach((el)=>{
    const gid=el.dataset.categoryId;
    el.querySelector(".category-name").onclick=async()=>{await save();store.lastCategoryId=gid;el.classList.toggle("folded");mark()};
    el.querySelector(".category-name").oncontextmenu=(e)=>categoryMenu(e,gid);
    el.querySelector(".category-add").onclick=()=>addNote(gid);
  });
  initListDragging();
}

$("#toggleChannelsPane").onclick=()=>{store.hideChannels=!store.hideChannels;render();mark()};
$("#toggleNotesPane").onclick=()=>{store.hideNotes=!store.hideNotes;render();mark()};

function moveBeforeOrAfter(items, sourceId, targetId, after) {
  const from=items.findIndex(x=>x.id===sourceId), target=items.findIndex(x=>x.id===targetId);
  if(from<0||target<0||from===target)return items;
  const next=items.slice(), [moved]=next.splice(from,1);
  const at=next.findIndex(x=>x.id===targetId)+(after?1:0);
  next.splice(at,0,moved);
  return next;
}
function finishListDrop() {
  document.querySelectorAll('.dragging,.drop-before,.drop-after').forEach(el=>el.classList.remove('dragging','drop-before','drop-after'));
  $("#dragDestinations").classList.remove("show");
  $("#dragDestinations").dataset.mode="";
  dragItem=null;
  suppressClickUntil=Date.now()+250;
}
function wireSortable(elements,type,idOf,onMove) {
  elements.forEach(el=>{
    el.addEventListener('dragstart',e=>{
      if(selectMode||e.target.closest('.category-add')){e.preventDefault();return}
      e.stopPropagation();
      dragItem={type,id:idOf(el),sourceChannelId:store.lastChannelId};
      if(type==='note')dragItem.sourceCategoryId=el.closest('.category').dataset.categoryId;
      capture();
      el.classList.add('dragging');
      e.dataTransfer.effectAllowed='move';
      e.dataTransfer.setData('text/plain',dragItem.id);
    });
    el.addEventListener('dragover',e=>{
      if(!dragItem||dragItem.type!==type||dragItem.id===idOf(el))return;
      e.preventDefault();e.stopPropagation();
      const rect=el.getBoundingClientRect(),after=e.clientY>rect.top+rect.height/2;
      el.classList.toggle('drop-before',!after);el.classList.toggle('drop-after',after);
      e.dataTransfer.dropEffect='move';
    });
    el.addEventListener('dragleave',()=>el.classList.remove('drop-before','drop-after'));
    el.addEventListener('drop',e=>{
      if(!dragItem||dragItem.type!==type)return;
      e.preventDefault();e.stopPropagation();
      const rect=el.getBoundingClientRect(),after=e.clientY>rect.top+rect.height/2;
      onMove(dragItem.id,idOf(el),after);
      finishListDrop();render();mark();save();
    });
    el.addEventListener('dragend',e=>{e.stopPropagation();finishListDrop()});
  });
}
function initListDragging(){
  wireSortable(document.querySelectorAll('#channels .channel'),'channel',el=>el.dataset.id,(source,target,after)=>{
    const slots=[];store.channels.forEach((c,i)=>{if(c.groupId===store.lastGroupId)slots.push(i)});
    const ordered=moveBeforeOrAfter(slots.map(i=>store.channels[i]),source,target,after);
    slots.forEach((slot,i)=>store.channels[slot]=ordered[i]);
  });
  wireSortable(document.querySelectorAll('#notes > .category'),'category',el=>el.dataset.categoryId,(source,target,after)=>{
    moveCategory(source,store.lastChannelId,target,after);
  });
  document.querySelectorAll('.category').forEach(catEl=>{
    const cat=channel().categories.find(x=>x.id===catEl.dataset.categoryId);
    wireSortable(catEl.querySelectorAll('.category-notes > .note'),'note',el=>el.dataset.id,(source,target,after)=>{
      moveNote(source,cat.id,target,after);
    });
    const list=catEl.querySelector('.category-notes');
    list.addEventListener('dragover',e=>{
      if(dragItem?.type!=='note'||e.target.closest('.note'))return;
      e.preventDefault();e.stopPropagation();list.classList.add('drop-inside');
    });
    list.addEventListener('dragleave',e=>{if(!list.contains(e.relatedTarget))list.classList.remove('drop-inside')});
    list.addEventListener('drop',e=>{
      if(dragItem?.type!=='note'||e.target.closest('.note'))return;
      e.preventDefault();e.stopPropagation();moveNote(dragItem.id,cat.id);finishListDrop();render();mark();save();
    });
  });
  document.querySelectorAll('#channels .channel').forEach(el=>{
    el.addEventListener('dragover',e=>{
      if(!dragItem||!['note','category'].includes(dragItem.type)||el.dataset.id===dragItem.sourceChannelId)return;
      e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';showDragDestinations(el,el.dataset.id);
    });
    el.addEventListener('drop',e=>{
      if(dragItem?.type!=='category'||el.dataset.id===dragItem.sourceChannelId)return;
      e.preventDefault();e.stopPropagation();moveCategory(dragItem.id,el.dataset.id);completeCrossMove(el.dataset.id,dragItem.id,'category');
    });
  });
  $("#groupButton").ondragover=e=>{
    if(dragItem?.type!=='channel')return;
    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';showChannelGroupDestinations();
  };
}

function channelById(cid){return store.channels.find(c=>c.id===cid)}
function findNoteLocation(nid){
  for(const c of store.channels)for(const cat of c.categories||[]){const index=(cat.notes||[]).findIndex(n=>n.id===nid);if(index>=0)return{channel:c,category:cat,index}}
  return null;
}
function findCategoryLocation(gid){
  for(const c of store.channels){const index=(c.categories||[]).findIndex(g=>g.id===gid);if(index>=0)return{channel:c,index}}
  return null;
}
function ensureCategory(c){
  if(!c.categories.length)c.categories.push({id:id(),name:'메모장',notes:[]});
}
function moveNote(nid,targetCategoryId,targetNoteId='',after=true){
  const source=findNoteLocation(nid),targetChannel=store.channels.find(c=>c.categories?.some(g=>g.id===targetCategoryId));
  const target=targetChannel?.categories.find(g=>g.id===targetCategoryId);
  if(!source||!target)return false;
  const [moved]=source.category.notes.splice(source.index,1);
  let at=target.notes.findIndex(n=>n.id===targetNoteId);
  if(at<0)at=target.notes.length;else if(after)at++;
  target.notes.splice(Math.max(0,at),0,moved);
  return true;
}
function moveCategory(gid,targetChannelId,targetCategoryId='',after=true){
  const source=findCategoryLocation(gid),target=channelById(targetChannelId);
  if(!source||!target)return false;
  const [moved]=source.channel.categories.splice(source.index,1);
  let at=target.categories.findIndex(g=>g.id===targetCategoryId);
  if(at<0)at=target.categories.length;else if(after)at++;
  target.categories.splice(Math.max(0,at),0,moved);
  ensureCategory(source.channel);
  return true;
}
function showDragDestinations(channelEl,cid){
  const panel=$("#dragDestinations"),c=channelById(cid),rect=channelEl.getBoundingClientRect();
  panel.dataset.mode='channel-contents';
  panel.style.left=(rect.right+10)+'px';panel.style.top=Math.min(rect.top,innerHeight-260)+'px';
  if(dragItem.type==='category'){
    panel.innerHTML=`<strong>${esc(c.name)}</strong><div class="drag-target" data-channel-id="${cid}">이 채널의 맨 아래로 이동</div>`;
  }else{
    panel.innerHTML=`<strong>${esc(c.name)}</strong>${c.categories.map(g=>`<div class="drag-target" data-channel-id="${cid}" data-category-id="${g.id}">${esc(g.name)}</div>`).join('')}`;
  }
  panel.classList.add('show');
  panel.querySelectorAll('.drag-target').forEach(target=>{
    target.ondragover=e=>{e.preventDefault();e.stopPropagation();target.classList.add('over');e.dataTransfer.dropEffect='move'};
    target.ondragleave=()=>target.classList.remove('over');
    target.ondrop=e=>{
      e.preventDefault();e.stopPropagation();
      if(dragItem.type==='note')moveNote(dragItem.id,target.dataset.categoryId);
      else moveCategory(dragItem.id,cid);
      completeCrossMove(cid,dragItem.id,dragItem.type,target.dataset.categoryId);
    };
  });
}
async function showChannelGroupDestinations(){
  const panel=$("#dragDestinations"),movingId=dragItem?.id;
  if(!movingId||panel.dataset.mode===`groups:${movingId}`)return;
  panel.dataset.mode=`groups:${movingId}`;
  const rect=$("#groupButton").getBoundingClientRect();
  panel.style.left=(rect.right+10)+'px';panel.style.top=Math.max(8,rect.top)+'px';
  panel.innerHTML='<strong>이동할 그룹 확인 중…</strong>';panel.classList.add('show');
  const locked=new Set(await api().LockedGroups());
  if(dragItem?.type!=='channel'||dragItem.id!==movingId)return;
  const choices=store.groups.filter(g=>g.id!==store.lastGroupId);
  panel.innerHTML=`<strong>채널을 이동할 그룹</strong>${choices.length?choices.map(g=>`<div class="drag-target ${locked.has(g.id)?'locked':''}" data-group-id="${g.id}"><span>${esc(g.name)}</span>${locked.has(g.id)?'<small>다른 창에서 사용 중</small>':''}</div>`).join(''):'<div class="drag-empty">이동할 다른 그룹이 없습니다.</div>'}`;
  panel.querySelectorAll('.drag-target:not(.locked)').forEach(target=>{
    target.ondragover=e=>{e.preventDefault();e.stopPropagation();target.classList.add('over');e.dataTransfer.dropEffect='move'};
    target.ondragleave=()=>target.classList.remove('over');
    target.ondrop=e=>{e.preventDefault();e.stopPropagation();moveChannelAcrossGroups(movingId,target.dataset.groupId)};
  });
}
async function moveChannelAcrossGroups(cid,gid){
  finishListDrop();
  await save();
  try{
    store=await api().MoveChannelToGroup(cid,gid,store);
    dirty=false;normalize();render();
    const target=store.groups.find(g=>g.id===gid);
    $("#status").textContent=`‘${target?.name||'대상 그룹'}’으로 채널 이동 완료`;
  }catch(e){
    render();
    await ask('채널 이동 실패',String(e));
  }
}
function completeCrossMove(cid,movedId,type,categoryId=''){
  store.lastChannelId=cid;
  if(type==='note'){
    store.lastCategoryId=categoryId;store.lastNoteId=movedId;
  }else{
    store.lastCategoryId=movedId;store.lastNoteId=channelById(cid).categories.find(g=>g.id===movedId)?.notes[0]?.id||allNotes()[0]?.id||'';
  }
  finishListDrop();render();mark();save();
}
async function switchChannel(cid) {
  await save();
  for(const n of allNotes()){n.content="";n.contentLoaded=false}
  store.lastChannelId = cid;
  store.lastCategoryId = channel().categories[0]?.id || "";
  store.lastNoteId = allNotes()[0]?.id || "";
  await openTab(store.lastNoteId);
  render();
  mark();
}
async function switchNote(nid) {
  await save();
  const previous=note();if(previous&&previous.id!==nid){previous.content="";previous.contentLoaded=false}
  store.lastNoteId = nid;
  await openTab(nid);
  const owner=channel().categories.find(g=>g.notes.some(n=>n.id===nid));
  if(owner) store.lastCategoryId=owner.id;
  render();
  mark();
}
function noteRecord(nid){
  for(const c of store.channels)if(c.groupId===store.lastGroupId)for(const cat of c.categories||[]){const n=(cat.notes||[]).find(n=>n.id===nid);if(n)return{channel:c,category:cat,note:n}}
  return null;
}
function tabLimitMax(){return Math.max(1,Math.min(99,Math.round(+store.maxTabs||5)))}
function syncTabOpenSeq(){
  const open=new Set(store.openNoteIds||[]);
  for(const nid of open)if(!tabOpenSeq.has(nid))tabOpenSeq.set(nid,++tabOpenSeqNext);
  for(const nid of [...tabOpenSeq.keys()])if(!open.has(nid))tabOpenSeq.delete(nid);
}
function closeTabsForLimit(protectedIds){
  if(store.limitTabs!==true)return [];
  syncTabOpenSeq();
  const max=tabLimitMax(),removed=[],protectedSet=protectedIds instanceof Set?protectedIds:new Set(Array.isArray(protectedIds)?protectedIds:[protectedIds].filter(Boolean));
  while(store.openNoteIds.length>max){
    const candidates=store.openNoteIds.filter(nid=>!protectedSet.has(nid)&&!detachedTabs.has(nid));
    if(!candidates.length)break;
    let victim=candidates[0];
    for(const nid of candidates){
      const a=tabOpenSeq.get(nid)??0,b=tabOpenSeq.get(victim)??0;
      if(store.tabLimitPolicy==="newest"?a>b:a<b)victim=nid;
    }
    store.openNoteIds=store.openNoteIds.filter(nid=>nid!==victim);
    tabOpenSeq.delete(victim);
    removed.push(victim);
  }
  return removed;
}
async function persistTabState(){
  try{const t=await api().SaveStore(store);dirty=false;$("#status").textContent=`${t} · 자동저장 완료`}catch(e){$("#status").textContent="저장 실패: "+e}
}
async function openTab(nid){
  if(!nid||store.openNoteIds.includes(nid))return [];
  store.openNoteIds.push(nid);
  tabOpenSeq.set(nid,++tabOpenSeqNext);
  if(store.limitTabs!==true)return [];
  await save();
  const removed=closeTabsForLimit(new Set([nid,store.lastNoteId]));
  if(removed.length){
    renderTabs();
    dirty=true;
    clearTimeout(saveTimer);
    await persistTabState();
  }
  return removed;
}
function renderTabs(){
  const tabs=$("#tabs");
  tabs.innerHTML=store.openNoteIds.map(nid=>{const r=noteRecord(nid);if(!r)return'';return `<div class="memo-tab ${nid===store.lastNoteId?'active':''} ${detachedTabs.has(nid)?'detached':''}" draggable="true" data-id="${nid}" title="${esc(r.note.title)}"><span>${esc(r.note.name||r.note.title)}</span>${detachedTabs.has(nid)?'<i title="분리된 창에서 편집 중">↗</i>':'<button title="탭 닫기">×</button>'}</div>`}).join('');
  tabs.querySelectorAll('.memo-tab').forEach(tab=>{
    const nid=tab.dataset.id;
    tab.onclick=e=>{if(e.target.closest('button')||detachedTabs.has(nid))return;switchTab(nid)};
    tab.querySelector('button')?.addEventListener('click',e=>{e.stopPropagation();closeTab(nid)});
    tab.ondragstart=e=>{if(detachedTabs.has(nid)){e.preventDefault();return}capture();tabDragId=nid;tab.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',nid)};
    tab.ondragover=e=>{if(!tabDragId||tabDragId===nid)return;e.preventDefault();e.dataTransfer.dropEffect='move';tab.classList.add('drop-tab')};
    tab.ondragleave=()=>tab.classList.remove('drop-tab');
    tab.ondrop=e=>{e.preventDefault();const from=store.openNoteIds.indexOf(tabDragId),to=store.openNoteIds.indexOf(nid);if(from>=0&&to>=0){const[m]=store.openNoteIds.splice(from,1);store.openNoteIds.splice(to,0,m)}tabDragId='';renderTabs();mark()};
    tab.ondragend=e=>{tab.classList.remove('dragging');const outside=e.clientX<=0||e.clientY<=0||e.clientX>=innerWidth-1||e.clientY>=innerHeight-1;if(tabDragId===nid&&outside)detachTab(nid);tabDragId=''};
  });
}
async function switchTab(nid){
  const r=noteRecord(nid);if(!r)return;
  await save();const previous=note();if(previous&&previous.id!==nid){previous.content='';previous.contentLoaded=false}
  store.lastChannelId=r.channel.id;store.lastCategoryId=r.category.id;store.lastNoteId=nid;render();mark();
}
async function closeTab(nid){
  const index=store.openNoteIds.indexOf(nid);store.openNoteIds=store.openNoteIds.filter(id=>id!==nid);tabOpenSeq.delete(nid);
  if(store.lastNoteId===nid){const next=store.openNoteIds[Math.min(index,store.openNoteIds.length-1)];if(next)return switchTab(next);await openTab(nid)}
  renderTabs();mark();
}
async function detachTab(nid){
  const r=noteRecord(nid);if(!r)return;await save();
  try{await api().OpenDetachedNote(nid,r.note.title);detachedTabs.add(nid);render();$("#status").textContent='메모를 별도 창으로 분리했습니다.'}catch(e){await ask('창 분리 실패',String(e))}
}
// The "selected" outline is UI state only. It must never be saved, and an
// image that was cut and pasted back (its clipboard HTML carries the class)
// must not keep it.
function stripImageSelection(root, keep = null) {
  root.querySelectorAll("img.selected").forEach((img) => {
    if (img === keep) return;
    img.classList.remove("selected");
    if (!img.className) img.removeAttribute("class");
  });
}
function editorHTML() {
  const clone = $("#editor").cloneNode(true);
  stripImageSelection(clone);
  return clone.innerHTML;
}
function syncImageSelection() {
  if (selectedImage && !$("#editor").contains(selectedImage)) {
    selectedImage = null;
  }
  stripImageSelection($("#editor"), selectedImage);
  imageTools();
}
function capture() {
  const n = note();
  if (!n) return;
  n.title = $("#title").value.trim() || "제목 없음";
  if(n.contentLoaded) n.content = editorHTML();
  if (n.titleLinked) n.name = n.title;
  dirty = true;
}
async function ensureNoteLoaded(nid) {
  const target=allNotes().find(n=>n.id===nid);if(!target||target.contentLoaded)return;
  try{const content=await api().LoadNoteContent(nid);if(note()?.id!==nid)return;target.content=withoutLegacyTitle(content,target.title);target.contentLoaded=true;const editorHadFocus=document.activeElement===$("#editor");$("#editor").innerHTML=target.content;selectedImage=null;syncImageSelection();if(editorHadFocus)requestImeAnchor();if(target.content!==content)mark()}catch(e){$("#status").textContent="메모 로딩 실패: "+e}
}
function mark() {
  dirty = true;
  clearTimeout(saveTimer);
  if(store.periodicAutoSave!==false) saveTimer = setTimeout(save, 1200);
}
async function save() {
  if (!api() || !dirty) return;
  capture();
  try {
    const t = await api().SaveStore(store);
    dirty = false;
    $("#status").textContent = `${t} · 자동저장 완료`;
  } catch (e) {
    $("#status").textContent = "저장 실패: " + e;
  }
}
setInterval(() => dirty && store.periodicAutoSave!==false && save(), 5000);
addEventListener("beforeunload", save);
function ask(title, message, value) {
  $("#askTitle").textContent = title;
  $("#askMessage").textContent = message || "";
  $("#askInput").style.display = value === undefined ? "none" : "block";
  $("#askInput").value = value ?? "";
  $("#askModal").classList.add("show");
  if (value !== undefined) setTimeout(() => $("#askInput").select(), 0);
  return new Promise((resolve) => (askResolve = resolve));
}
function closeAsk(value) {
  $("#askModal").classList.remove("show");
  askResolve?.(value);
  askResolve = null;
}
$("#askOK").onclick = () => closeAsk($("#askInput").style.display === "none" ? true : $("#askInput").value);
$("#askCancel").onclick = () => closeAsk(null);
$("#askInput").onkeydown = (e) => { if (e.key === "Enter") $("#askOK").click(); };
function menu(e, items) {
  e.preventDefault();
  const m = $("#context");
  m.innerHTML = items
    .map((x, i) =>
      x.sep
        ? "<hr>"
        : `<button data-i="${i}" class="${x.danger ? "danger" : ""}">${x.check !== undefined ? `<span>${x.check ? "✓" : " "}</span>` : ""}${esc(x.label)}</button>`,
    )
    .join("");
  m.style.display = "block";
  m.style.left = Math.min(e.clientX, innerWidth - 230) + "px";
  m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 10) + "px";
  m.querySelectorAll("button").forEach(
    (b) =>
      (b.onclick = () => {
        items[+b.dataset.i].run();
        $("#context").style.display = "none";
      }),
  );
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#context")) $("#context").style.display = "none";
  if (!e.target.closest("#groupPopover,#groupButton")) $("#groupPopover").classList.remove("show");
});
async function renderGroupPopover() {
  const p=$("#groupPopover");
  const locked=new Set(await api().LockedGroups());
  p.innerHTML=`<div class="group-title">채널 그룹</div>${store.groups.map(g=>`<div class="group-row ${g.id===store.lastGroupId?'active':''} ${locked.has(g.id)?'locked':''}" data-id="${g.id}"><button class="group-select" ${locked.has(g.id)?'disabled':''}><b>${esc(g.name)}</b><small>${locked.has(g.id)?'다른 창에서 작업 중':store.channels.filter(c=>c.groupId===g.id).length+'개 채널'}</small></button><button class="group-edit" title="명칭 수정" ${locked.has(g.id)?'disabled':''}>✎</button><button class="group-delete" title="삭제" ${locked.has(g.id)?'disabled':''}>×</button></div>`).join('')}<button id="addGroup" class="add-group">＋ 새 그룹</button>`;
  p.querySelectorAll('.group-row').forEach(row=>{const gid=row.dataset.id;row.querySelector('.group-select').onclick=()=>selectGroup(gid);row.querySelector('.group-edit').onclick=()=>renameGroup(gid);row.querySelector('.group-delete').onclick=()=>deleteGroup(gid)});
  $('#addGroup').onclick=addGroup;
}
$("#groupButton").onclick=async(e)=>{e.stopPropagation();await renderGroupPopover();$("#groupPopover").classList.toggle("show")};
async function selectGroup(gid){await save();try{await api().AcquireGroup(gid)}catch(e){return ask("선택할 수 없음",String(e))}store=await api().ReloadStore();normalize();store.lastGroupId=gid;const c=visibleChannels()[0];store.lastChannelId=c?.id||'';store.lastCategoryId=c?.categories[0]?.id||'';store.lastNoteId=c?.categories.flatMap(g=>g.notes)[0]?.id||'';store.openNoteIds=store.lastNoteId?[store.lastNoteId]:[];detachedTabs.clear();$("#groupPopover").classList.remove("show");$("#startupGroupModal").classList.remove("show");render();mark()}
async function addGroup(){const v=await ask("새 그룹","그룹 이름을 입력하세요.","새 그룹");if(!v?.trim())return;const g={id:id(),name:v.trim()};store.groups.push(g);store.lastGroupId=g.id;$("#groupPopover").classList.remove("show");render();mark();await selectGroup(g.id)}
async function renameGroup(gid){if(gid!==store.lastGroupId)await selectGroup(gid);const g=store.groups.find(x=>x.id===gid),v=await ask("그룹 명칭 수정","새 그룹 이름을 입력하세요.",g.name);if(v?.trim()){g.name=v.trim();render();await renderGroupPopover();mark()}}
async function deleteGroup(gid){if(store.groups.length===1)return ask("삭제할 수 없음","마지막 그룹은 삭제할 수 없습니다.");if(gid!==store.lastGroupId)await selectGroup(gid);const g=store.groups.find(x=>x.id===gid),count=store.channels.filter(c=>c.groupId===gid).length;if(!(await ask("그룹 삭제",`‘${g.name}’ 그룹과 포함된 채널 ${count}개를 삭제할까요?`)))return;store.groups=store.groups.filter(x=>x.id!==gid);store.channels=store.channels.filter(c=>c.groupId!==gid);const next=store.groups[0].id;store.lastGroupId=next;$("#groupPopover").classList.remove("show");render();mark();await save();await selectGroup(next)}
function channelMenu(e, cid) {
  const c = store.channels.find((x) => x.id === cid);
  menu(e, [
    {
      label: "채널 이름 수정",
      run: async () => {
        const v = await ask("채널 이름 수정", "새 채널 이름을 입력하세요.", c.name);
        if (v?.trim()) {
          c.name = v.trim();
          render();
          mark();
        }
      },
    },
    {
      label: "채널 이미지 설정",
      run: async () => {
        const a = await api().SelectImages();
        if (a?.[0]) {
          const edited=await editChannelImage(a[0].dataUrl);
          if(edited){c.image=edited;render();mark()}
        }
      },
    },
    {
      label: "채널 이미지 제거",
      run: () => {
        c.image = "";
        render();
        mark();
      },
    },
    { sep: true },
    { label: "채널 삭제", danger: true, run: () => deleteChannel(cid) },
  ]);
}
function noteMenu(e, nid) {
  const n = allNotes().find((x) => x.id === nid);
  menu(e, [
    {
      label: "메모장 명칭 수정",
      run: async () => {
        const v = await ask("메모장 명칭 수정", "목록에 표시할 명칭을 입력하세요.", n.name);
        if (v?.trim()) {
          n.name = v.trim();
          n.titleLinked = false;
          render();
          mark();
        }
      },
    },
    {
      label: "제목과 명칭 연동",
      check: n.titleLinked,
      run: () => {
        n.titleLinked = !n.titleLinked;
        if (n.titleLinked) n.name = n.title;
        render();
        mark();
      },
    },
    { sep: true },
    { label: "메모장 삭제", danger: true, run: () => deleteNote(nid) },
  ]);
}
function categoryMenu(e, gid) {
  const g=channel().categories.find(x=>x.id===gid);
  menu(e,[{label:"카테고리 이름 수정",run:async()=>{const v=await ask("카테고리 이름 수정","새 이름을 입력하세요.",g.name);if(v?.trim()){g.name=v.trim();render();mark()}}},{sep:true},{label:"카테고리 삭제",danger:true,run:()=>deleteCategory(gid)}]);
}
async function deleteCategory(gid) {
  const c=channel(),g=c.categories.find(x=>x.id===gid);
  if(c.categories.length===1) return ask("삭제할 수 없음","마지막 카테고리는 삭제할 수 없습니다.");
  if(!(await ask("카테고리 삭제",`‘${g.name}’ 카테고리와 포함된 메모 ${g.notes.length}개를 삭제할까요?`)))return;
  c.categories=c.categories.filter(x=>x.id!==gid);
  if(store.lastCategoryId===gid)store.lastCategoryId=c.categories[0].id;
  store.openNoteIds=(store.openNoteIds||[]).filter(id=>!g.notes.some(n=>n.id===id));
  for(const deletedNote of g.notes)tabOpenSeq.delete(deletedNote.id);
  if(g.notes.some(n=>n.id===store.lastNoteId))store.lastNoteId=allNotes()[0]?.id||"";
  // openNoteIds에 들어간 삭제 대상이 남으면 normalize()가 되살리므로 함께 정리합니다.
  render();mark();
}
async function deleteChannel(cid) {
  if (visibleChannels().length === 1)
    return ask("삭제할 수 없음", "그룹의 마지막 채널은 삭제할 수 없습니다.");
  if (!(await ask("채널 삭제", "이 채널과 모든 메모장을 삭제할까요?"))) return;
  store.channels = store.channels.filter((x) => x.id !== cid);
  if (store.lastChannelId === cid) {
    const next=visibleChannels()[0];
    store.lastChannelId = next.id;
    store.lastCategoryId = next.categories[0]?.id || "";
    store.lastNoteId = next.categories.flatMap(g=>g.notes)[0]?.id || "";
  }
  store.openNoteIds=(store.openNoteIds||[]).filter(id=>noteRecord(id));
  render();
  mark();
}
async function deleteNote(nid) {
  const c = channel();
  if (allNotes().length === 1) return ask("삭제할 수 없음", "마지막 메모장은 삭제할 수 없습니다.");
  if (!(await ask("메모장 삭제", "이 메모장을 삭제할까요?"))) return;
  for(const g of c.categories)g.notes=g.notes.filter(x=>x.id!==nid);
  store.openNoteIds=(store.openNoteIds||[]).filter(id=>id!==nid);
  tabOpenSeq.delete(nid);
  if (store.lastNoteId === nid) store.lastNoteId = allNotes()[0].id;
  render();
  mark();
  await save();
}
function toggleSelected(nid) {
  selectedNotes.has(nid) ? selectedNotes.delete(nid) : selectedNotes.add(nid);
  render();
}
$("#toggleNotes").onclick = () => { notesCollapsed = !notesCollapsed; render(); };
$("#bulkDelete").onclick = () => { selectMode = !selectMode; selectedNotes.clear(); notesCollapsed = false; render(); };
$("#cancelSelect").onclick = () => { selectMode = false; selectedNotes.clear(); render(); };
$("#deleteSelected").onclick = async () => {
  const c = channel();
  if (!selectedNotes.size) return ask("선택 필요", "삭제할 메모장을 선택하세요.");
  if (allNotes().length - selectedNotes.size < 1) return ask("삭제할 수 없음", "채널에는 메모장이 하나 이상 있어야 합니다.");
  if (!(await ask("여러 메모장 삭제", `선택한 ${selectedNotes.size}개 메모장을 삭제할까요?`))) return;
  for(const g of c.categories){
    for(const deletedNote of g.notes.filter(n=>selectedNotes.has(n.id))) tabOpenSeq.delete(deletedNote.id);
    g.notes=g.notes.filter(n=>!selectedNotes.has(n.id));
  }
  store.openNoteIds=(store.openNoteIds||[]).filter(id=>!selectedNotes.has(id));
  if (selectedNotes.has(store.lastNoteId)) store.lastNoteId = allNotes()[0].id;
  selectedNotes.clear(); selectMode = false; render(); mark(); await save();
};
function syncListTitle(title) {
  const n = note();
  n.title = title.trim() || "제목 없음";
  if (n.titleLinked) {
    n.name = n.title;
    const b = $(`#notes [data-id="${n.id}"] b`);
    if (b) b.textContent = n.name;
  }
}
$("#title").oninput = () => {
  syncListTitle($("#title").value);
  capture();
  mark();
};
$("#editor").oninput = () => {
  syncImageSelection();
  capture();
  mark();
};
document
  .querySelectorAll("[data-cmd]")
  .forEach((b) => {b.onmousedown=e=>e.preventDefault();b.onclick = () => {restoreEditorSelection();document.execCommand(b.dataset.cmd);rememberEditorSelection();mark()}});
$("#font").onchange = (e) =>
  (restoreEditorSelection(),document.execCommand("fontName", false, e.target.value),rememberEditorSelection(),mark());
$("#textColor").onchange = (e) => {
  restoreEditorSelection();
  const selection = getSelection();
  if (!selection.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0), span = document.createElement("span");
  span.dataset.noteColor = e.target.value;
  span.append(range.extractContents());
  range.insertNode(span);
  selection.removeAllRanges();
  mark();
};
function rememberEditorSelection(){
  const selection=getSelection();if(!selection.rangeCount)return;
  const range=selection.getRangeAt(0),node=range.commonAncestorContainer;
  if($("#editor").contains(node.nodeType===Node.ELEMENT_NODE?node:node.parentElement))savedEditorRange=range.cloneRange();
}
function showSavedEditorSelection(){
  if(!savedEditorRange||!globalThis.Highlight||!globalThis.CSS?.highlights)return;
  CSS.highlights.set("saved-editor-selection",new Highlight(savedEditorRange.cloneRange()));
}
function hideSavedEditorSelection(){globalThis.CSS?.highlights?.delete("saved-editor-selection")}
function restoreEditorSelection(){
  if(!savedEditorRange)return false;
  const selection=getSelection();selection.removeAllRanges();selection.addRange(savedEditorRange.cloneRange());return true;
}
document.addEventListener('selectionchange',rememberEditorSelection);
function fontSize(pt) {
  const preserved=savedEditorRange?.cloneRange();
  if(!preserved)return;
  $("#editor").focus({preventScroll:true});
  const selection=getSelection();selection.removeAllRanges();selection.addRange(preserved);
  document.execCommand("fontSize", false, "7");
  $("#editor")
    .querySelectorAll('font[size="7"]')
    .forEach((x) => {
      x.removeAttribute("size");
      x.style.fontSize = pt + "pt";
    });
  rememberEditorSelection();
  showSavedEditorSelection();
  mark();
}
$("#size").onpointerdown = () => {rememberEditorSelection();showSavedEditorSelection()};
$("#size").onfocus = showSavedEditorSelection;
$("#size").onchange = (e) =>
  fontSize(Math.max(6, Math.min(144, +e.target.value || 10)));
$("#size").onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  fontSize(Math.max(6, Math.min(144, +e.currentTarget.value || 10)));
};
$("#editor").addEventListener("pointerdown",hideSavedEditorSelection);
document.querySelectorAll("[data-size]").forEach(
  (b) =>
    (b.onmousedown=e=>e.preventDefault(),b.onclick = () => {
      $("#size").value = b.dataset.size;
      fontSize(+b.dataset.size);
    }),
);
$("#addChannel").onclick = async () => {
  const v = await ask("새 채널", "채널 이름을 입력하세요.", "새 채널");
  if (!v?.trim()) return;
  const g={id:id(),name:"메모장",notes:[newNote()]};
  const c = { id: id(), name: v.trim(), image: "", groupId:store.lastGroupId, categories: [g] };
  store.channels.push(c);
  store.lastChannelId = c.id;
  store.lastCategoryId = g.id;
  store.lastNoteId = g.notes[0].id;
  await openTab(store.lastNoteId);
  render();
  mark();
};
$("#addNote").onclick = async () => {
  const v=await ask("새 카테고리","카테고리 이름을 입력하세요.","새 카테고리");
  if(!v?.trim())return;
  const g={id:id(),name:v.trim(),notes:[]};channel().categories.push(g);store.lastCategoryId=g.id;render();mark();
};
async function addNote(gid) {
  await save();
  const n = newNote();
  const g=channel().categories.find(x=>x.id===gid)||category();
  g.notes.push(n);
  store.lastCategoryId=g.id;
  store.lastNoteId = n.id;
  await openTab(n.id);
  render();
  mark();
}
async function insertImages(items) {
  $("#editor").focus();
  for (const x of items) {
    let src = x.dataUrl;
    if (!src && x instanceof File)
      src = await new Promise((r) => {
        const f = new FileReader();
        f.onload = () => r(f.result);
        f.readAsDataURL(x);
      });
    document.execCommand(
      "insertHTML",
      false,
      `<img src="${src}" style="width:${store.imageInsertWidth || 100}%;margin-left:auto;margin-right:auto"><p><br></p>`,
    );
  }
  mark();
}
function placeEditorCaretAt(x,y){
  const range=document.caretRangeFromPoint?.(x,y);
  if(!range||!$("#editor").contains(range.startContainer))return;
  const selection=getSelection();selection.removeAllRanges();selection.addRange(range);savedEditorRange=range.cloneRange();
}
$("#image").onclick = async () =>
  insertImages((await api().SelectImages()) || []);
$("#editor").onpaste = (e) => {
  const f = [...e.clipboardData.files].filter((x) =>
    x.type.startsWith("image/"),
  );
  if (f.length) {
    e.preventDefault();
    insertImages(f);
  }
};
$("#editor").ondragover = (e) => e.preventDefault();
$("#editor").ondrop = (e) => {
  e.preventDefault();
  if (window._wails?.flags?.enableFileDrop) return;
  const f = [...e.dataTransfer.files].filter((x) =>
    x.type.startsWith("image/"),
  );
  if (f.length) {
    insertImages(f);
  }
};
$("#editor").onclick = (e) => {
  selectedImage = e.target.tagName === "IMG" ? e.target : null;
  $("#editor")
    .querySelectorAll("img")
    .forEach((x) => x.classList.toggle("selected", x === selectedImage));
  imageTools();
};
function imageTools() {
  $("#imageTools").classList.toggle("show", !!selectedImage);
  $("#resizeBox").classList.toggle("show", !!selectedImage);
  if (selectedImage)
    $("#imageWidth").value = Math.round(
      parseFloat(selectedImage.style.width) || 100,
    );
  updateResizeBox();
}
function updateResizeBox() {
  if (!selectedImage) return;
  const r = selectedImage.getBoundingClientRect(), box = $("#resizeBox");
  box.style.left = r.left + "px"; box.style.top = r.top + "px";
  box.style.width = r.width + "px"; box.style.height = r.height + "px";
}
$("#editor").addEventListener("scroll", updateResizeBox);
addEventListener("resize", updateResizeBox);
document.querySelectorAll("#resizeBox i").forEach((handle) => {
  handle.onpointerdown = (e) => {
    if (!selectedImage) return;
    e.preventDefault(); handle.setPointerCapture(e.pointerId);
    const startX=e.clientX,startY=e.clientY,startW=selectedImage.offsetWidth,startH=selectedImage.offsetHeight,ratio=startW/startH,corner=handle.dataset.handle;
    const move=(p)=>{
      const dx=(corner.includes("w")?-1:1)*(p.clientX-startX),dy=(corner.includes("n")?-1:1)*(p.clientY-startY);
      let w=Math.max(40,startW+dx),h=Math.max(30,startH+dy);
      if(p.shiftKey){if(Math.abs(dx)>Math.abs(dy))h=w/ratio;else w=h*ratio}
      selectedImage.style.width=w+"px";selectedImage.style.height=h+"px";selectedImage.style.maxWidth="none";updateResizeBox();mark();
    };
    const up=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",up)};
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",up);
  };
});
$("#imageWidth").oninput = (e) => {
  if (selectedImage) {
    const width = Math.max(5, Math.min(100, +e.target.value || 100));
    selectedImage.style.width = width + "%";
    selectedImage.style.height = "auto";
    selectedImage.style.maxWidth = "100%";
    store.imageInsertWidth = width;
    updateResizeBox();
    mark();
  }
};
$("#imageWidth").onchange = (e) => api().SetImageInsertWidth(Math.max(5, Math.min(100, +e.target.value || 100)));
document.querySelectorAll("[data-align]").forEach(
  (b) =>
    (b.onclick = () => {
      if (!selectedImage) return;
      const a = b.dataset.align;
      selectedImage.style.marginLeft = a === "left" ? "0" : "auto";
      selectedImage.style.marginRight = a === "right" ? "0" : "auto";
      selectedImage.style.display = "block";
      mark();
    }),
);
let cropResolve=null,cropState={zoom:1,x:0,y:0};
function updateCrop(){const img=$("#cropImage");img.style.transform=`translate(calc(-50% + ${cropState.x}px),calc(-50% + ${cropState.y}px)) scale(${cropState.zoom})`}
function resetCrop(){const img=$("#cropImage"),stage=$(".crop-stage"),size=stage.clientWidth||320;if(img.naturalWidth&&img.naturalHeight){const base=Math.max(size/img.naturalWidth,size/img.naturalHeight);img.style.width=img.naturalWidth*base+"px";img.style.height=img.naturalHeight*base+"px"}cropState={zoom:1,x:0,y:0};$("#cropZoom").value=100;updateCrop()}
function editChannelImage(src){const img=$("#cropImage");img.onload=resetCrop;img.src=src;$("#imageEditModal").classList.add("show");if(img.complete)resetCrop();return new Promise(r=>cropResolve=r)}
function closeCrop(value){$("#imageEditModal").classList.remove("show");cropResolve?.(value);cropResolve=null}
$("#cropZoom").oninput=e=>{cropState.zoom=+e.target.value/100;updateCrop()};$("#cropReset").onclick=resetCrop;$("#cropCancel").onclick=()=>closeCrop(null);$("#closeImageEdit").onclick=()=>closeCrop(null);
$(".crop-stage").onpointerdown=e=>{e.preventDefault();const stage=e.currentTarget,pid=e.pointerId,sx=e.clientX,sy=e.clientY,ox=cropState.x,oy=cropState.y;stage.setPointerCapture?.(pid);const move=p=>{if(p.pointerId!==pid)return;cropState.x=ox+p.clientX-sx;cropState.y=oy+p.clientY-sy;updateCrop()};const stop=p=>{if(p.pointerId!==undefined&&p.pointerId!==pid)return;window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);stage.removeEventListener('lostpointercapture',stop);if(stage.hasPointerCapture?.(pid))stage.releasePointerCapture(pid)};window.addEventListener('pointermove',move);window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);stage.addEventListener('lostpointercapture',stop)};
$("#cropApply").onclick=()=>{const img=$("#cropImage"),canvas=document.createElement('canvas');canvas.width=canvas.height=200;const ctx=canvas.getContext('2d'),scale=Math.max(200/img.naturalWidth,200/img.naturalHeight)*cropState.zoom,w=img.naturalWidth*scale,h=img.naturalHeight*scale,f=200/($(".crop-stage").clientWidth||320);ctx.drawImage(img,(200-w)/2+cropState.x*f,(200-h)/2+cropState.y*f,w,h);closeCrop(canvas.toDataURL('image/png'))};
$("#openSettings").onclick = () => $("#modal").classList.add("show");
$("#closeSettings").onclick = () => $("#modal").classList.remove("show");
$("#openWebView2License").onclick = () => Browser.OpenURL("https://developer.microsoft.com/microsoft-edge/api/eula/webview2");
document.body.insertAdjacentHTML("beforeend", '<div id="licenseModal" class="modal"><div class="dialog license-dialog"><header><h2>오픈소스 라이선스</h2><button id="closeLicense">×</button></header><section><pre id="licenseText"></pre></section></div></div>');
$("#openLicenses").onclick = async () => {
  const text = await api().ThirdPartyNotices();
  $("#licenseText").textContent = text;
  $("#licenseModal").classList.add("show");
};
$("#closeLicense").onclick = () => $("#licenseModal").classList.remove("show");
$("#licenseModal").onclick = (e) => { if (e.target.id === "licenseModal") e.currentTarget.classList.remove("show"); };
$("#modal").onclick = (e) => {
  if (e.target.id === "modal") e.currentTarget.classList.remove("show");
};
$("#theme").onchange = (e) => {
  store.theme = e.target.value;
  applyTheme();
  mark();
};
$("#showGroupPopup").onchange=async(e)=>{store.showGroupPopup=e.target.checked;store.settingsVersion=3;dirty=true;clearTimeout(saveTimer);await save()};
$("#periodicAutoSave").onchange=async(e)=>{store.periodicAutoSave=e.target.checked;store.settingsVersion=3;dirty=true;clearTimeout(saveTimer);await save()};
async function enforceTabLimitNow(){
  if(store.limitTabs!==true)return;
  syncTabOpenSeq();
  if(store.openNoteIds.length<=tabLimitMax())return;
  if(dirty)await save();
  const removed=closeTabsForLimit(store.lastNoteId);
  if(!removed.length)return;
  renderTabs();
  dirty=true;
  clearTimeout(saveTimer);
  await persistTabState();
  $("#status").textContent+=" · 탭 "+removed.length+"개 자동 닫힘";
}
$("#limitTabs").onchange=async(e)=>{
  store.limitTabs=e.target.checked;
  store.settingsVersion=3;
  dirty=true;clearTimeout(saveTimer);applyTheme();
  await save();
  await enforceTabLimitNow();
};
$("#maxTabs").onchange=async(e)=>{
  store.maxTabs=Math.max(1,Math.min(99,Math.round(+e.target.value||5)));
  e.target.value=store.maxTabs;
  store.settingsVersion=3;
  dirty=true;clearTimeout(saveTimer);
  await save();
  await enforceTabLimitNow();
};
$("#tabLimitPolicy").onchange=async(e)=>{
  store.tabLimitPolicy=e.target.value==="newest"?"newest":"oldest";
  store.settingsVersion=3;
  dirty=true;clearTimeout(saveTimer);
  await save();
};
async function showStartupGroups(){
  const locked=new Set(await api().LockedGroups()),box=$("#startupGroups");
  box.innerHTML=store.groups.map(g=>`<button data-id="${g.id}" ${locked.has(g.id)?'disabled':''}><b>${esc(g.name)}</b><small>${locked.has(g.id)?'다른 창에서 작업 중':'선택하여 편집 시작'}</small></button>`).join('')+'<button id="startupAddGroup" class="startup-add"><b>＋ 새 그룹 생성</b><small>새 작업 공간을 만들어 시작합니다</small></button>';
  box.querySelectorAll('button[data-id]').forEach(b=>b.onclick=()=>selectGroup(b.dataset.id));
  $("#startupAddGroup").onclick=addGroup;
  $("#startupGroupModal").classList.add("show");
}
$("#backup").onclick = async () => {
  await save();
  const p = await api().BackupAll();
  if (p) $("#status").textContent = "백업 완료 · " + p;
};
$("#backupGroup").onclick=async()=>{await save();const gid=$("#groupDataSelect").value,p=await api().BackupGroup(gid);if(p)$("#status").textContent="그룹 백업 완료 · "+p};
$("#restoreGroup").onclick=async()=>{await save();const bundle=await api().RestoreGroup();if(!bundle?.group?.id)return;store.groups.push(bundle.group);store.channels.push(...(bundle.channels||[]));render();mark();await selectGroup(bundle.group.id);$("#modal").classList.remove("show");$("#status").textContent="그룹 복원 완료"};
$("#restore").onclick = async () => {
  if (!(await ask("전체 복원", "현재 데이터를 백업 파일로 교체할까요?"))) return;
  const s = await api().RestoreAll();
  if (s?.channels) {
    store = s;
    dirty = false;
    render();
    $("#modal").classList.remove("show");
  }
};
$("#export").onclick = async () => {
  capture();
  const n = note(),
    p = await api().ExportNote(n.title, n.content);
  if (p) $("#status").textContent = "내보내기 완료 · " + p;
};
async function manualSave(){capture();dirty=true;clearTimeout(saveTimer);await save();$("#status").textContent=$("#status").textContent.replace("자동저장 완료","수동 저장 완료")}
$("#manualSave").onclick=manualSave;
function searchArgs(){return [$("#searchQuery").value,$("#searchScope").value,store.lastGroupId,store.lastChannelId,store.lastCategoryId,store.lastNoteId]}
function openSearch(){$("#searchModal").classList.add("show");setTimeout(()=>$("#searchQuery").focus(),0)}
$("#openSearch").onclick=openSearch;$("#closeSearch").onclick=()=>$("#searchModal").classList.remove("show");$("#searchModal").onclick=e=>{if(e.target.id==="searchModal")e.currentTarget.classList.remove("show")};
async function runSearch(){await save();const [q,scope,gid,cid,catid,nid]=searchArgs();if(!q.trim())return;const results=await api().SearchNotes(q,scope,gid,cid,catid,nid);const total=(results||[]).reduce((a,x)=>a+x.matches,0);$("#searchSummary").textContent=`${results?.length||0}개 메모에서 ${total}건 찾음`;$("#searchResults").innerHTML=(results||[]).map((r,i)=>`<button data-i="${i}"><b>${esc(r.noteName)}</b><small>${esc(r.groupName)} / ${esc(r.channelName)} / ${esc(r.categoryName)} · ${r.matches}건</small><span>${esc(r.snippet)}</span></button>`).join('');$("#searchResults").querySelectorAll('button').forEach(b=>b.onclick=()=>openSearchResult(results[+b.dataset.i]))}
async function openSearchResult(r){if(r.groupId!==store.lastGroupId)await selectGroup(r.groupId);store.lastChannelId=r.channelId;store.lastCategoryId=r.categoryId;store.lastNoteId=r.noteId;await openTab(r.noteId);$("#searchModal").classList.remove("show");render();mark()}
$("#runSearch").onclick=runSearch;$("#searchQuery").onkeydown=e=>{if(e.key==="Enter")runSearch()};
$("#runReplace").onclick=async()=>{const [q,scope,gid,cid,catid,nid]=searchArgs(),repl=$("#replaceText").value;if(!q.trim())return;if(!(await ask("범위 내 모두 바꾸기",`‘${q}’ 텍스트를 모두 바꿀까요?`)))return;await save();const result=await api().ReplaceNotes(q,repl,scope,gid,cid,catid,nid);const current=note();if(current){current.content="";current.contentLoaded=false}render();const skipped=(result.skippedGroups||[]).map(id=>store.groups.find(g=>g.id===id)?.name||id);$("#searchSummary").textContent=`${result.files}개 메모에서 ${result.replacements}건 변경${skipped.length?' · 작업 중이라 제외: '+skipped.join(', '):''}`;await runSearch()};
document.addEventListener("keydown",e=>{if(!(e.ctrlKey||e.metaKey))return;const key=e.key.toLowerCase();if(key==="s"){e.preventDefault();manualSave()}else if(key==="f"){e.preventDefault();openSearch()}});
$("#import").onclick = async () => {
  const imported = await api().ImportNote();
  if (!imported?.id) return;
  await save();
  category().notes.push(imported);
  store.lastNoteId = imported.id;
  await openTab(imported.id);
  render();
  mark();
  $("#status").textContent = "메모 불러오기 완료";
};
async function boot() {
  try {
    store = await api().GetStore();
    const fonts = await api().SystemFonts();
    $("#font").innerHTML = fonts
      .map((f) => `<option value="${esc(f)}">${esc(f)}</option>`)
      .join("");
    normalize();render();
    if(!closeHandlerRegistered){
      closeHandlerRegistered=true;
      Events.On("app:before-close",async()=>{capture();dirty=true;clearTimeout(saveTimer);try{const t=await api().SaveStore(store);dirty=false;$("#status").textContent=`${t} · 종료 전 저장 완료`;await api().FinishClose()}catch(e){$("#status").textContent="종료 전 저장 실패: "+e}});
      Events.On("note:reattach",async event=>{const nid=event.data;detachedTabs.delete(nid);await openTab(nid);render();mark();$("#status").textContent='분리된 메모가 탭으로 돌아왔습니다.'});
      Events.On("note:updated",event=>{const data=event.data||{},r=noteRecord(data.noteId);if(!r)return;r.note.title=data.title||r.note.title;if(r.note.titleLinked)r.note.name=r.note.title;r.note.content=data.content;r.note.contentLoaded=true;if(!dirty||store.lastNoteId!==data.noteId){if(store.lastNoteId===data.noteId)render();else renderTabs()}});
      Events.On("editor:images-dropped",event=>{const data=event.data||{};if(data.target!=="main")return;placeEditorCaretAt(data.x,data.y);insertImages(data.images||[])});
      Events.On("image:insert-width",event=>{const width=+event.data;if(width>=5&&width<=100)store.imageInsertWidth=width});
    }
    if(store.showGroupPopup!==false) await showStartupGroups();
    else { try{await api().AcquireGroup(store.lastGroupId)}catch{await showStartupGroups()} }
  } catch {
    setTimeout(boot, 100);
  }
}
boot();
