document.querySelectorAll('[data-vehicle]').forEach(link => link.addEventListener('click', () => {
  document.querySelector('#vehicle-select').value = link.dataset.vehicle;
}));
document.querySelectorAll('[data-confirm]').forEach(form => form.addEventListener('submit', event => {
  if (!window.confirm(form.dataset.confirm)) event.preventDefault();
}));
const start = document.querySelector('[name="start"]');
const end = document.querySelector('[name="end"]');
if (start && end) start.addEventListener('change', () => { end.min = start.value; });
