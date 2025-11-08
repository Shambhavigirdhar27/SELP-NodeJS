// generic helpers
export function qs(sel, root=document){ return root.querySelector(sel); }
export function qsa(sel, root=document){ return Array.from(root.querySelectorAll(sel)); }


// date min constraint
qsa('input[type=date]').forEach(i => {
if (!i.value) i.valueAsDate = new Date();
});