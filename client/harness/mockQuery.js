export const postError = (d) => new Promise((r) => { window.__posted = (window.__posted || []).concat([d]); setTimeout(() => r({}), 400); });
