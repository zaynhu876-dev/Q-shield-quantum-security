const filters = byId('filters');
const detail = byId('detail');
const query = new URLSearchParams(location.search);
let page = Math.max(1, parseInt(query.get('page'), 10) || 1);
let version = 0;
let detailVersion = 0;

function syncUrl(id) {
    const params = new URLSearchParams(new FormData(filters));
    if (page > 1) params.set('page', page);
    if (id) params.set('run', id);
    for (const key of [...params.keys()]) if (!params.get(key)) params.delete(key);
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''));
}

async function showDetail(id) {
    const current = ++detailVersion;
    byId('report').hidden = true;
    const message = byId('detail-message');
    message.textContent = 'Loading details…';
    detail.showModal();
    syncUrl(id);
    try {
        const data = await api('experiments/' + id);
        if (current !== detailVersion) return;
        message.textContent = '';
        renderReport(data);
    } catch (error) {
        if (current === detailVersion) message.textContent = error.message;
    }
}
detail.onclose = () => {
    detailVersion++;
    syncUrl();
};

function createRow(run) {
    const row = document.createElement('button');
    row.className = 'history-row';
    for (const value of ['#' + run.id, run.attack_type, run.timestamp + ' UTC',
        run.measurement_basis + ' basis', run.qber_percentage + ' QBER']) {
        const item = document.createElement('span');
        item.textContent = value;
        row.append(item);
    }
    const verdict = document.createElement('span');
    setStatus(verdict, run.threat_status);
    row.append(verdict);
    row.onclick = () => showDetail(run.id);
    return row;
}

async function loadHistory(number, initial = false) {
    const current = ++version;
    const params = new URLSearchParams(new FormData(filters));
    params.set('page', number);
    params.set('per_page', 10);
    const list = byId('history-list');
    const total = byId('history-total');
    total.textContent = 'Loading history…';
    list.replaceChildren();
    byId('history-head').hidden = byId('paging').hidden = true;
    try {
        const data = await api('experiments?' + params);
        if (current !== version) return;
        if (number > Math.max(1, data.pages)) return loadHistory(1);
        page = number;
        if (!detail.open) syncUrl();
        byId('history-head').hidden = !data.total;
        list.replaceChildren(...data.experiments.map(createRow));
        total.textContent = data.total ? data.total + (data.total === 1 ? ' experiment' : ' experiments')
            : (params.get('attack_type') || params.get('threat_status') ? 'No matches. Try clearing the filters.' : 'No experiments yet. Run one to get started.');
        byId('paging').hidden = data.pages <= 1;
        byId('page').textContent = 'Page ' + page + ' of ' + data.pages;
        byId('prev').disabled = page <= 1;
        byId('next').disabled = page >= data.pages;
        if (!initial && number > 0 && !filters.contains(document.activeElement)) {
            list.firstElementChild?.focus();
        }
    } catch (error) {
        if (current === version) total.textContent = error.message;
    }
}

for (const field of filters.querySelectorAll('select')) field.value = query.get(field.name) || '';
filters.onchange = () => loadHistory(1);
filters.onreset = () => setTimeout(() => loadHistory(1));
byId('prev').onclick = () => loadHistory(page - 1);
byId('next').onclick = () => loadHistory(page + 1);
loadHistory(page, true);
if (/^[1-9]\d*$/.test(query.get('run'))) showDetail(query.get('run'));
