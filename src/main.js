// Publish probe: a page with no imports at all, to see whether the upload
// failure comes from the vendored engine rather than from the app itself.
const stage = document.getElementById('stage');
stage.textContent = 'publish probe';
