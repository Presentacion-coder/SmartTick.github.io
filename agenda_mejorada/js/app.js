/* =============================================
   MI AGENDA SENATI — app.js
   IndexedDB, Alarmas, Calendario, UI, GCalendar, Menú Móvil, Notificaciones PWA
   ============================================= */

'use strict';

// ========================
// DB
// ========================
const DB_NAME = 'MiAgendaDB';
const DB_VERSION = 2;
let db;

function initDB() {
    return new Promise((res, rej) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onerror = e => rej(e.target.error);
        req.onsuccess = e => { db = e.target.result; res(db); };
        req.onupgradeneeded = e => {
            const d = e.target.result;
            if (!d.objectStoreNames.contains('tasks')) {
                d.createObjectStore('tasks', { keyPath: 'id' });
            }
        };
    });
}
function getAllTasks()    { return new Promise(r => { const t = db.transaction(['tasks'],'readonly'); t.objectStore('tasks').getAll().onsuccess = e => r(e.target.result || []); }); }
function saveTask(task)  { return new Promise(r => { const t = db.transaction(['tasks'],'readwrite'); t.objectStore('tasks').put(task).onsuccess = () => r(); }); }
function deleteTask(id)  { return new Promise(r => { const t = db.transaction(['tasks'],'readwrite'); t.objectStore('tasks').delete(id).onsuccess = () => r(); }); }

// ========================
// ESTADO
// ========================
let currentTimeFilter = 'all_days';
let currentCatFilter  = 'all';
let currentEditId     = null;
let calViewDate       = new Date();
let calSelectedDate   = null;

// ========================
// MENÚ LATERAL MÓVIL
// ========================
const mobileMenuBtn = document.getElementById('mobileMenuBtn');
const appSidebar = document.getElementById('appSidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');

function toggleSidebar() {
    appSidebar.classList.toggle('open');
    sidebarOverlay.classList.toggle('open');
}

if (mobileMenuBtn && appSidebar && sidebarOverlay) {
    mobileMenuBtn.addEventListener('click', toggleSidebar);
    sidebarOverlay.addEventListener('click', toggleSidebar);
}

// ========================
// TOAST
// ========================
function toast(msg, type = 'info', duration = 3500) {
    const area = document.getElementById('toastArea');
    const icons = { 
        success: '<i class="bi bi-check-circle-fill toast-icon"></i>', 
        error: '<i class="bi bi-x-circle-fill toast-icon"></i>', 
        warning: '<i class="bi bi-exclamation-triangle-fill toast-icon"></i>', 
        info: '<i class="bi bi-info-circle-fill toast-icon"></i>' 
    };
    const el = document.createElement('div');
    el.className = `toast-msg toast-${type}`;
    el.innerHTML = `<span>${icons[type]||icons['info']}</span> ${sanitize(msg)}`;
    area.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(40px)';
        el.style.transition = 'all 0.3s';
        setTimeout(() => el.remove(), 320);
    }, duration);
}

// ========================
// SANITIZE
// ========================
function sanitize(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}

// ========================
// MODAL
// ========================
const taskModal  = document.getElementById('taskModal');
const modalTitle = document.getElementById('modalTitle');
const taskDesc   = document.getElementById('taskDesc');
const taskDate   = document.getElementById('taskDate');
const taskTime   = document.getElementById('taskTime');
const taskTags   = document.getElementById('taskTags');

function openModal(editTask = null) {
    currentEditId = null;
    taskModal.classList.add('open');
    taskModal.removeAttribute('aria-hidden');

    if (editTask) {
        currentEditId = editTask.id;
        modalTitle.innerHTML = '<i class="bi bi-pencil-square"></i> Editar apunte';
        taskDesc.value = editTask.desc;
        taskDate.value = editTask.date;
        taskTime.value = editTask.time;
        taskTags.value = (editTask.tags || []).join(', ');
        document.getElementById('taskLifeCycle').value = editTask.lifecycle || 'volatile';
        document.getElementById('alarmSound').value = editTask.alarmSound || 'alarm-urgent';
        const radio = document.querySelector(`input[name="taskColor"][value="${editTask.color}"]`);
        if (radio) radio.checked = true;
        document.querySelectorAll('#alarmOptions input').forEach(cb => {
            cb.checked = (editTask.alarmMinutes || [15]).includes(Number(cb.value));
        });
    } else {
        modalTitle.innerHTML = '<i class="bi bi-journal-plus"></i> Nuevo apunte';
        document.getElementById('postitForm') && document.getElementById('postitForm').reset();
        taskDesc.value = '';
        taskTags.value = '';
        taskDate.value = calSelectedDate || todayStr();
        taskTime.value = '';
        document.getElementById('taskLifeCycle').value = 'volatile';
        document.getElementById('alarmSound').value = 'alarm-urgent';
        document.querySelector('input[name="taskColor"][value="post-it-yellow"]').checked = true;
        document.querySelectorAll('#alarmOptions input').forEach(cb => {
            cb.checked = cb.value === '15';
        });
    }
    setTimeout(() => taskDesc.focus(), 150);
}

function closeModal() {
    taskModal.classList.remove('open');
    taskModal.setAttribute('aria-hidden', 'true');
    currentEditId = null;
}

document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
taskModal.addEventListener('click', e => { if (e.target === taskModal) closeModal(); });
if(document.getElementById('openNewTaskBtn')) document.getElementById('openNewTaskBtn').addEventListener('click', () => openModal());
document.getElementById('fabBtn').addEventListener('click', () => openModal());

// ========================
// SAVE TASK
// ========================
document.getElementById('saveTaskBtn').addEventListener('click', async () => {
    const desc = taskDesc.value.trim();
    const date = taskDate.value;
    const time = taskTime.value;
    if (!desc) { toast('Escribe una descripción.', 'warning'); return; }
    if (!date) { toast('Elige una fecha.', 'warning'); return; }
    if (!time) { toast('Elige una hora.', 'warning'); return; }

    const tagsArray = taskTags.value.split(',').map(t => t.trim()).filter(Boolean);
    const color     = document.querySelector('input[name="taskColor"]:checked')?.value || 'post-it-yellow';
    const lifecycle = document.getElementById('taskLifeCycle').value;
    const alarmSound = document.getElementById('alarmSound').value;
    const alarmMinutes = [...document.querySelectorAll('#alarmOptions input:checked')].map(c => Number(c.value));

    const task = {
        id: currentEditId || ('task_' + Date.now()),
        desc, date, time, color, lifecycle, tags: tagsArray,
        alarmSound, alarmMinutes,
        status: 'active',
        notifiedAt: [],
        createdAt: currentEditId ? undefined : new Date().toISOString()
    };

    if (currentEditId) {
        const all = await getAllTasks();
        const old = all.find(t => t.id === currentEditId);
        if (old) { task.createdAt = old.createdAt; task.status = old.status; task.notifiedAt = old.notifiedAt || []; }
    }

    await saveTask(task);
    closeModal();
    await render();
    toast(currentEditId ? 'Apunte actualizado.' : 'Apunte creado.', 'success');
});

// ========================
// HELPERS DATE & GOOGLE CALENDAR
// ========================
function todayStr() { return new Date().toISOString().split('T')[0]; }
function tomorrowStr() { return new Date(Date.now() + 86400000).toISOString().split('T')[0]; }
function weekRange() {
    const now = new Date();
    const start = new Date(now); start.setDate(now.getDate() - now.getDay() + 1); start.setHours(0,0,0,0);
    const end   = new Date(start); end.setDate(start.getDate() + 6); end.setHours(23,59,59,999);
    return [start, end];
}
function formatDateLabel(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    const td = todayStr(), tm = tomorrowStr();
    let prefix = '';
    if (dateStr === td) prefix = '<i class="bi bi-calendar2-event"></i> HOY — ';
    else if (dateStr === tm) prefix = '<i class="bi bi-calendar2-plus"></i> Mañana — ';
    return prefix + d.toLocaleDateString('es-ES', { weekday:'long', day:'numeric', month:'long' });
}

function getGoogleCalendarUrl(task) {
    const text = encodeURIComponent(task.desc);
    const dt = new Date(`${task.date}T${task.time}:00`);
    const endDt = new Date(dt.getTime() + 60*60*1000); // +1 hora
    const formatDt = (d) => d.toISOString().replace(/-|:|\.\d+/g, '');
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${formatDt(dt)}/${formatDt(endDt)}`;
}

// ========================
// RENDER
// ========================
async function render() {
    const all = await getAllTasks();
    renderBoard(all);
    renderUpcoming(all);
    renderStats(all);
    renderCalendar(all);
}

async function renderBoard(all) {
    const container = document.getElementById('boardContainer');
    const today = todayStr(), tom = tomorrowStr();
    const [ws, we] = weekRange();

    const filtered = all.filter(t => {
        if (currentCatFilter !== 'all' && t.color !== currentCatFilter) return false;
        if (currentTimeFilter === 'trash')    return t.status === 'deleted';
        if (t.status === 'deleted')           return false;

        if (currentTimeFilter === 'today')    return t.date === today;
        if (currentTimeFilter === 'tomorrow') return t.date === tom;
        if (currentTimeFilter === 'week') {
            const d = new Date(t.date + 'T00:00:00').getTime();
            return d >= ws.getTime() && d <= we.getTime();
        }
        if (calSelectedDate) return t.date === calSelectedDate;
        return true;
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="board-empty">
                <i class="bi bi-journal-x board-empty-icon" style="font-size: 3rem;"></i>
                <div class="board-empty-text">No hay apuntes aquí todavía</div>
            </div>`;
        return;
    }

    const grouped = filtered.reduce((acc, t) => {
        const k = currentTimeFilter === 'trash' && t.deletedAt ? t.deletedAt.split('T')[0] : t.date;
        if (!acc[k]) acc[k] = [];
        acc[k].push(t);
        return acc;
    }, {});

    const sortedDates = Object.keys(grouped).sort();
    const frag = document.createDocumentFragment();

    sortedDates.forEach(date => {
        grouped[date].sort((a,b) => a.time.localeCompare(b.time));

        const col = document.createElement('div');
        col.className = 'date-column';

        const isToday = date === today;
        const labelClass = isToday ? 'date-column-label today-label' : 'date-column-label';
        let labelText = currentTimeFilter === 'trash'
            ? '<i class="bi bi-trash3"></i> Eliminado: ' + new Date(date + 'T00:00:00').toLocaleDateString('es-ES', { day:'numeric', month:'short' })
            : formatDateLabel(date);

        col.innerHTML = `
            <div class="date-column-header">
                <div class="${labelClass}">${labelText}</div>
                <div class="date-column-count">${grouped[date].length} apunte${grouped[date].length !== 1 ? 's' : ''}</div>
            </div>
            <div class="drop-zone" data-date="${date}"></div>
        `;

        const zone = col.querySelector('.drop-zone');
        grouped[date].forEach(task => {
            zone.appendChild(buildCard(task));
        });

        frag.appendChild(col);
    });

    container.innerHTML = '';
    container.appendChild(frag);
    initDnD();
}

function buildCard(task) {
    const card = document.createElement('div');
    const isCompleted = task.status === 'completed';
    const isUrgent = task.color === 'post-it-pink' && !isCompleted;
    card.className = `post-it-card ${task.color} ${isCompleted ? 'post-it-completed' : ''} ${isUrgent ? 'pulse-warning' : ''}`;
    card.id = task.id;
    card.dataset.id = task.id;

    const tagsHTML = (task.tags || []).length
        ? `<div class="card-tags">${task.tags.map(t=>`<span class="card-tag">#${sanitize(t)}</span>`).join('')}</div>`
        : '';

    let actionsHTML = '';
    if (currentTimeFilter === 'trash') {
        actionsHTML = `
            <button class="card-btn card-btn-done" onclick="restoreTask('${task.id}',event)"><i class="bi bi-arrow-return-left"></i> Restaurar</button>
            <button class="card-btn card-btn-del" onclick="hardDelete('${task.id}',event)"><i class="bi bi-trash"></i> Borrar</button>
        `;
    } else {
        const doneBtn = !isCompleted
            ? `<button class="card-btn card-btn-done" onclick="completeTask('${task.id}',event)"><i class="bi bi-check-lg"></i> Listo</button>`
            : '';
        
        const gcalBtn = !isCompleted 
            ? `<a href="${getGoogleCalendarUrl(task)}" target="_blank" class="card-btn card-btn-gcal" title="Añadir a Google Calendar"><i class="bi bi-google"></i> Calendar</a>` 
            : '';

        actionsHTML = `
            ${doneBtn}
            ${gcalBtn}
            <button class="card-btn card-btn-edit" onclick="editTask('${task.id}',event)"><i class="bi bi-pencil"></i> Editar</button>
            <button class="card-btn card-btn-del" onclick="softDelete('${task.id}',event)"><i class="bi bi-x-lg"></i></button>
        `;
    }

    card.innerHTML = `
        <div class="card-time">
            <i class="bi bi-clock"></i> ${task.time}
            <span class="lifecycle-badge">${task.lifecycle === 'persistent' ? '<i class="bi bi-pin-angle-fill"></i> Fijo' : 'Volátil'}</span>
        </div>
        <div class="card-desc ${isCompleted ? 'completed-text' : ''}">${sanitize(task.desc)}</div>
        ${tagsHTML}
        <div class="card-actions">${actionsHTML}</div>
    `;
    return card;
}

// ========================
// CARD ACTIONS
// ========================
window.completeTask = async function(id, e) {
    if(e) e.stopPropagation();
    const all = await getAllTasks();
    const t = all.find(x => x.id === id);
    if (!t) return;
    const card = document.getElementById(id);
    if (card) { card.style.transform='scale(0.9)'; card.style.opacity='0'; card.style.transition='all 0.3s'; }
    setTimeout(async () => {
        t.status = 'completed';
        await saveTask(t);
        await render();
        toast('Marcado como completado', 'success');
    }, 300);
};

window.editTask = async function(id, e) {
    if(e) e.stopPropagation();
    const all = await getAllTasks();
    const t = all.find(x => x.id === id);
    if (t) openModal(t);
};

window.softDelete = async function(id, e) {
    if(e) e.stopPropagation();
    const all = await getAllTasks();
    const t = all.find(x => x.id === id);
    if (t) { t.status='deleted'; t.deletedAt=new Date().toISOString(); await saveTask(t); await render(); }
};

window.restoreTask = async function(id, e) {
    if(e) e.stopPropagation();
    const all = await getAllTasks();
    const t = all.find(x => x.id === id);
    if (t) { t.status='active'; t.deletedAt=null; await saveTask(t); await render(); toast('Restaurado.','info'); }
};

window.hardDelete = async function(id, e) {
    if(e) e.stopPropagation();
    if (!confirm('¿Borrar este apunte definitivamente?')) return;
    await deleteTask(id);
    await render();
    toast('Eliminado permanentemente.','warning');
};

// ========================
// DRAG & DROP
// ========================
function initDnD() {
    document.querySelectorAll('.drop-zone').forEach(zone => {
        new Sortable(zone, {
            group: 'board',
            animation: 150,
            ghostClass: 'sortable-ghost',
            delay: 80,
            delayOnTouchOnly: true,
            onEnd: async function(evt) {
                const taskId = evt.item.dataset.id;
                const newDate = evt.to.dataset.date;
                const all = await getAllTasks();
                const t = all.find(x => x.id === taskId);
                if (t && t.date !== newDate) {
                    t.date = newDate;
                    t.notifiedAt = [];
                    await saveTask(t);
                    await render();
                }
            }
        });
    });
}

// ========================
// FILTER TABS
// ========================
document.getElementById('filterTabs').addEventListener('click', e => {
    const btn = e.target.closest('.ftab');
    if (!btn) return;
    document.querySelectorAll('.ftab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentTimeFilter = btn.dataset.time;
    calSelectedDate = null;
    render();
});

document.getElementById('categoryFilter').addEventListener('change', e => {
    currentCatFilter = e.target.value;
    render();
});

// ========================
// MINI CALENDAR
// ========================
async function renderCalendar(allTasks) {
    const label = document.getElementById('calMonthLabel');
    const grid  = document.getElementById('calGrid');
    const year  = calViewDate.getFullYear();
    const month = calViewDate.getMonth();
    const td    = todayStr();

    label.textContent = calViewDate.toLocaleDateString('es-ES', { month:'long', year:'numeric' });

    const taskDates = new Set(
        (allTasks || []).filter(t => t.status === 'active' || t.status === 'completed')
            .map(t => t.date)
    );

    grid.innerHTML = '';
    ['Lu','Ma','Mi','Ju','Vi','Sa','Do'].forEach(d => {
        const cell = document.createElement('div');
        cell.className = 'cal-day-name';
        cell.textContent = d;
        grid.appendChild(cell);
    });

    const firstDay = new Date(year, month, 1);
    const startDow = (firstDay.getDay() + 6) % 7; 
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevDays = new Date(year, month, 0).getDate();

    for (let i = startDow - 1; i >= 0; i--) {
        const cell = document.createElement('div');
        cell.className = 'cal-day other-month';
        cell.textContent = prevDays - i;
        grid.appendChild(cell);
    }

    for (let d = 1; d <= daysInMonth; d++) {
        const cell = document.createElement('div');
        const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        let cls = 'cal-day';
        if (dateStr === td)              cls += ' today';
        if (taskDates.has(dateStr))      cls += ' has-tasks';
        if (dateStr === calSelectedDate) cls += ' selected';
        cell.className = cls;
        cell.textContent = d;
        cell.title = taskDates.has(dateStr) ? 'Hay apuntes este día' : '';
        cell.addEventListener('click', () => {
            calSelectedDate = calSelectedDate === dateStr ? null : dateStr;
            currentTimeFilter = 'all_days';
            document.querySelectorAll('.ftab').forEach(b => b.classList.remove('active'));
            document.querySelector('.ftab[data-time="all_days"]').classList.add('active');
            render();
            if (window.innerWidth <= 900) toggleSidebar(); 
        });
        grid.appendChild(cell);
    }

    const totalCells = startDow + daysInMonth;
    const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (let i = 1; i <= remaining; i++) {
        const cell = document.createElement('div');
        cell.className = 'cal-day other-month';
        cell.textContent = i;
        grid.appendChild(cell);
    }
}

document.getElementById('calPrev').addEventListener('click', () => {
    calViewDate.setMonth(calViewDate.getMonth() - 1);
    renderCalendar();
});
document.getElementById('calNext').addEventListener('click', () => {
    calViewDate.setMonth(calViewDate.getMonth() + 1);
    renderCalendar();
});

// ========================
// UPCOMING ALARMS
// ========================
async function renderUpcoming(allTasks) {
    const list = document.getElementById('upcomingList');
    const now  = new Date();

    const upcoming = (allTasks || [])
        .filter(t => t.status === 'active')
        .map(t => ({ task: t, dt: new Date(`${t.date}T${t.time}:00`) }))
        .filter(({ dt }) => dt > now)
        .sort((a,b) => a.dt - b.dt)
        .slice(0, 6);

    if (!upcoming.length) {
        list.innerHTML = '<div class="upcoming-empty">Sin alarmas próximas</div>';
        return;
    }

    list.innerHTML = upcoming.map(({ task, dt }) => {
        const diffMs   = dt - now;
        const diffMins = Math.round(diffMs / 60000);
        const diffH    = Math.floor(diffMins / 60);
        const diffM    = diffMins % 60;
        const delta    = diffH > 0 ? `en ${diffH}h ${diffM}m` : `en ${diffMins} min`;
        const urgent   = diffMins <= 30 ? 'upcoming-urgent' : '';
        return `
            <div class="upcoming-item ${urgent}" onclick="editTask('${task.id}',event); if(window.innerWidth<=900) toggleSidebar();">
                <div class="upcoming-item-time"><i class="bi bi-clock"></i> ${task.time} — ${task.date}</div>
                <div class="upcoming-item-desc">${sanitize(task.desc)}</div>
                <div class="upcoming-item-delta">${delta}</div>
            </div>
        `;
    }).join('');
}

// ========================
// STATS
// ========================
async function renderStats(allTasks) {
    const total    = (allTasks || []).filter(t => t.status === 'active').length;
    const today    = (allTasks || []).filter(t => t.status === 'active' && t.date === todayStr()).length;
    const urgent   = (allTasks || []).filter(t => t.status === 'active' && t.color === 'post-it-pink').length;
    const done     = (allTasks || []).filter(t => t.status === 'completed').length;

    document.getElementById('statsSummary').innerHTML = `
        <div class="stat-chip"><i class="bi bi-journals"></i> Total <span>${total}</span></div>
        <div class="stat-chip"><i class="bi bi-calendar-event"></i> Hoy <span>${today}</span></div>
        <div class="stat-chip"><i class="bi bi-exclamation-circle"></i> Urgentes <span>${urgent}</span></div>
        <div class="stat-chip"><i class="bi bi-check-circle"></i> Hechos <span>${done}</span></div>
    `;
}

// ========================
// CLOCK
// ========================
function updateClock() {
    const clockEl = document.getElementById('liveClock');
    if(clockEl) clockEl.textContent = new Date().toLocaleTimeString('es-PE');
}
setInterval(updateClock, 1000);
updateClock();

// ========================
// ALARM ENGINE PWA
// ========================
const audioCache = {};
function getAudio(name) {
    if (!audioCache[name]) {
        audioCache[name] = new Audio(`assets/${name}.mp3`);
    }
    return audioCache[name];
}

// Función explicita para solicitar permiso (Conectada al nuevo botón)
async function solicitarPermisosNotificacion() {
    if (!('Notification' in window)) {
        toast('Este dispositivo no soporta notificaciones', 'error');
        return;
    }

    if (Notification.permission === 'granted') {
        toast('Las notificaciones ya están activadas', 'info');
        return;
    }

    if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
            toast('Notificaciones activadas correctamente', 'success');
        } else {
            toast('Se denegó el permiso para notificar', 'warning');
        }
    } else {
        toast('Permisos bloqueados. Habilítalos en el navegador.', 'error');
    }
}

// Escuchar el clic del botón de la campanita
const btnNotificaciones = document.getElementById('btnNotificaciones');
if (btnNotificaciones) {
    btnNotificaciones.addEventListener('click', solicitarPermisosNotificacion);
}

// Motor de verificación que corre cada 30 segundos
async function checkAlarms() {
    const all  = await getAllTasks();
    const now  = new Date();

    for (const task of all) {
        if (task.status !== 'active') continue;

        const taskDT = new Date(`${task.date}T${task.time}:00`);
        const diffMs = taskDT - now;
        const diffMins = Math.floor(diffMs / 60000);

        const alarmMinutes = task.alarmMinutes || [15];
        const notifiedAt   = task.notifiedAt   || [];
        const sound        = task.alarmSound   || 'alarm-urgent';

        const el = document.getElementById(task.id);
        if (el) {
            if (diffMins <= 15 && diffMins >= 0) {
                el.classList.add('pulse-warning');
            } else {
                el.classList.remove('pulse-warning');
            }
        }

        for (const mins of alarmMinutes) {
            const key = `${task.id}_${mins}`;
            if (diffMins <= mins && diffMins > mins - 2 && !notifiedAt.includes(key)) {
                
                if (sound !== 'none') {
                    try { getAudio(sound).play(); } catch(err) {}
                }
                
                const body = mins === 0
                    ? `¡Ahora mismo! → ${task.desc}`
                    : `En ${mins} minutos → ${task.desc}`;
                
                if (Notification.permission === 'granted') {
                    // Si hay Service Worker, usar su registro para mejor soporte en segundo plano
                    if ('serviceWorker' in navigator) {
                        navigator.serviceWorker.ready.then(registration => {
                            registration.showNotification('Mi Agenda SENATI', {
                                body: body,
                                icon: 'assets/icon-512x512.png',
                                badge: 'assets/icon-512x512.png',
                                tag: key,
                                requireInteraction: mins === 0,
                                vibrate: [200, 100, 200]
                            });
                        });
                    } else {
                        // Fallback clásico
                        new Notification('Mi Agenda SENATI', {
                            body,
                            icon: 'assets/icon-512x512.png',
                            tag: key
                        });
                    }
                } else {
                    toast(body, mins === 0 ? 'error' : 'warning', 8000);
                }

                task.notifiedAt = [...notifiedAt, key];
                await saveTask(task);
                renderUpcoming(await getAllTasks());
            }
        }
    }
}

setInterval(checkAlarms, 30000);
checkAlarms();

// ========================
// OCR IMPORT
// ========================
document.getElementById('scheduleUploadBtn').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    toast('Procesando con OCR...', 'info');

    if (file.type.startsWith('image/')) {
        try {
            const worker = await Tesseract.createWorker('es');
            const result = await worker.recognize(file);
            await worker.terminate();
            const count = await fuzzyImport(result.data.text);
            toast(`OCR: ${count} actividades importadas.`, 'success');
        } catch(err) {
            toast('Falló el escaneo OCR.', 'error');
        }
    } else {
        const reader = new FileReader();
        reader.onload = async ev => {
            const count = await fuzzyImport(ev.target.result);
            toast(`${count} actividades importadas.`, 'success');
        };
        reader.readAsText(file);
    }
    e.target.value = '';
});

async function fuzzyImport(text) {
    const lines = text.split('\n');
    const today = new Date();
    const weekdayMap = { 'lune':1,'mart':2,'mier':3,'juev':4,'vier':5,'saba':6,'domi':7 };
    let count = 0;

    for (const line of lines) {
        const norm = line.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
        if (norm.length < 5) continue;

        const timeMatch = norm.match(/(\d{1,2})[:.](\d{2})/);
        const time = timeMatch ? `${timeMatch[1].padStart(2,'0')}:${timeMatch[2]}` : '08:00';
        let desc = timeMatch ? line.replace(timeMatch[0],'').trim() : line;

        let targetDate = new Date(today);
        for (const [key, dow] of Object.entries(weekdayMap)) {
            if (norm.includes(key)) {
                const cur = today.getDay() === 0 ? 7 : today.getDay();
                targetDate.setDate(today.getDate() + (dow - cur));
                break;
            }
        }

        if (desc.length > 3) {
            await saveTask({
                id: 'ocr_' + Date.now() + '_' + Math.random().toString(36).slice(2),
                desc: sanitize(desc),
                date: targetDate.toISOString().split('T')[0],
                time,
                color: 'post-it-blue',
                tags: ['Importado', 'OCR'],
                lifecycle: 'volatile',
                status: 'active',
                alarmMinutes: [15],
                alarmSound: 'alarm-urgent',
                notifiedAt: [],
                createdAt: new Date().toISOString()
            });
            count++;
        }
    }
    if (count > 0) await render();
    return count;
}

// ========================
// EXPORT / IMPORT
// ========================
document.getElementById('exportBtn').addEventListener('click', async () => {
    const all = await getAllTasks();
    const url = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(all, null, 2));
    const a = document.createElement('a');
    a.href = url;
    a.download = `agenda_respaldo_${todayStr()}.json`;
    a.click();
    toast('Respaldo descargado.', 'success');
});

document.getElementById('importBtn').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
        try {
            const imported = JSON.parse(ev.target.result);
            if (!Array.isArray(imported)) throw new Error('formato incorrecto');
            for (const t of imported) await saveTask(t);
            await render();
            toast(`${imported.length} apuntes restaurados.`, 'success');
        } catch(err) {
            toast('Archivo de respaldo inválido.', 'error');
        }
    };
    reader.readAsText(file);
    e.target.value = '';
});

// ========================
// KEYBOARD SHORTCUTS
// ========================
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        openModal();
    }
});

// ========================
// SERVICE WORKER (PWA)
// ========================
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(() => console.log('Service Worker Registrado'))
      .catch(() => {});
}

// ========================
// BOOTSTRAP
// ========================
(async function init() {
    await initDB();
    taskDate.value = todayStr();
    await render();
})();