(function(){
    function TableEnhancer(table){
        this.table = table;
        this.rows = Array.from(table.tBodies[0].rows);
        this.page = 1; this.pageSize = 8; this.sortKey = null; this.sortDir = 1; this.q = '';
        this.container = table.closest('.card');
        this.buildUI();
        this.apply();
    }

    TableEnhancer.prototype.buildUI = function(){
        const ctrl = document.createElement('div');
        ctrl.className = 'flex';
        ctrl.innerHTML = `
            <input placeholder="Search..." aria-label="Search" />
            <div class="right">
            <label>Rows
            <select>
            <option>5</option>
            <option selected>8</option>
            <option>10</option>
            <option>20</option>
            </select>
            </label>
            </div>`;
        this.container.insertBefore(ctrl, this.table);
        this.searchInput = ctrl.querySelector('input');
        this.sizeSelect = ctrl.querySelector('select');
        this.searchInput.addEventListener('input', () => { this.q = this.searchInput.value.toLowerCase(); this.page=1; this.apply(); });
        this.sizeSelect.addEventListener('change', () => { this.pageSize = parseInt(this.sizeSelect.value,10); this.page=1; this.apply(); });


        this.table.querySelectorAll('th').forEach((th, i) => {
            th.addEventListener('click', () => { this.sortKey = i; this.sortDir *= -1; this.apply(); });
        });


        const pager = document.createElement('div');
        pager.className = 'flex notice';
        pager.innerHTML = `
            <button class="primary" data-act="prev">Prev</button>
            <span class="right" data-role="info"></span>
            <button class="primary" data-act="next">Next</button>`;
        this.container.appendChild(pager);
        pager.addEventListener('click', (e)=>{
            const act = e.target.getAttribute('data-act');
            if (!act) return;
            if (act==='prev' && this.page>1) this.page--; else if (act==='next' && this.page < this.maxPage) this.page++;
            this.apply();
        });
        this.infoEl = pager.querySelector('[data-role=info]');
    };

    TableEnhancer.prototype.apply = function(){
        const q = this.q;
        const filtered = this.rows.filter(r => r.innerText.toLowerCase().includes(q));
        if (this.sortKey !== null) filtered.sort((a,b)=>{
            const av = a.cells[this.sortKey].innerText.trim().toLowerCase();
            const bv = b.cells[this.sortKey].innerText.trim().toLowerCase();
            return av.localeCompare(bv) * this.sortDir;
        });
        this.maxPage = Math.max(1, Math.ceil(filtered.length / this.pageSize));
        const start = (this.page-1)*this.pageSize;
        const end = start + this.pageSize;
        this.rows.forEach(r => r.style.display='none');
        filtered.slice(start, end).forEach(r => r.style.display='');
        this.infoEl.textContent = `Page ${this.page} / ${this.maxPage} — ${filtered.length} rows`;
    };

    document.addEventListener('DOMContentLoaded', ()=>{
        document.querySelectorAll('table.table').forEach(t => new TableEnhancer(t));
    });
})();