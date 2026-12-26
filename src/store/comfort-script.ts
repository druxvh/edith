export const COMFORT_KEY = "edith:comfort:v1";

/**
 * Runs in the page's head, before anything is drawn, so nothing jumps when the editor loads. It
 * does what `apply` in comfort-store.ts does later, and lives here so the server can write it
 * without loading the store.
 */
export const COMFORT_SCRIPT = `try{var c=JSON.parse(localStorage.getItem("${COMFORT_KEY}")||"{}"),d=document.documentElement.dataset;if(c.text&&c.text!=="normal")d.text=c.text;if(c.contrast)d.contrast="more";if(c.motion&&c.motion!=="system")d.motion=c.motion;if(c.targets)d.targets="large";if(c.focus)d.focus="strong"}catch(e){}`;
