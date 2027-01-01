/** These pages stay as they are on the live site. The new look begins behind the sign-in. The start page itself has no
 *  entry: on the live site it has a frame of its own. Empty this list to give them the new look as well. */
export const frontPages = "^/(?:coming-soon|contact|privacy|terms|changelog|pricing|sign-in|sign-up)(?:/|$)";
export const keepsLivePaint = (path: string) => new RegExp(frontPages).test(path);
