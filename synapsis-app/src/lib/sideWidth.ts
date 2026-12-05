// Channel list width, shared by SideResize (client) and layout.tsx (server, inline boot script).
export const SIDE_KEY = "synapsis.sidew";
export const SIDE_MIN = 180;
export const SIDE_MAX = 420;
export const SIDE_DEFAULT = 236;

/** Runs inline in <head> so a saved width shows on first paint, without a jump from the default. */
export const SIDE_BOOT = `try{var w=+localStorage.getItem("${SIDE_KEY}");if(w>=${SIDE_MIN}&&w<=${SIDE_MAX})document.documentElement.style.setProperty("--sidew",w+"px")}catch(e){}`;
