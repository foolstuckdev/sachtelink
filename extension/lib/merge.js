// Combines two versions of a save. `base` is what both sides last agreed on, when known.
import {parseNote, addText, setPage, setNotes, setSummary} from './note.js';

const paragraphs = (text) => text.split(/\n{2,}/);
const holds = (whole, part) => whole.startsWith(part) || paragraphs(part).every((p) => paragraphs(whole).includes(p));

export function mergeNotes(base, mine, theirs) {
  if (mine === theirs || mine === base) return theirs;
  if (theirs === base) return mine;
  if (!mine || (theirs && holds(theirs, mine))) return theirs;
  if (!theirs || holds(mine, theirs)) return mine;
  // Paragraph by paragraph: theirs, without what you took out, plus what you put in.
  const was = base ? paragraphs(base) : [];
  const here = paragraphs(mine);
  const kept = paragraphs(theirs).filter((p) => !was.includes(p) || here.includes(p));
  return [...kept, ...here.filter((p) => !was.includes(p) && !kept.includes(p))].join('\n\n');
}

export function merge(base, mine, theirs) {
  const [was, here, there] = [base === undefined ? undefined : parseNote(base), parseNote(mine), parseNote(theirs)];
  let out = theirs;
  for (const highlight of here.highlights) out = addText(out, highlight);
  // The page: whichever side changed it, and if both did, the fuller one.
  const mineIsNewer = was && there.page === was.page && here.page !== was.page;
  const theirsIsNewer = was && here.page === was.page && there.page !== was.page;
  if (mineIsNewer || (!theirsIsNewer && here.page.length > there.page.length)) out = setPage(out, here.page);
  // A summary can be made again, so yours is used only where theirs has nothing newer.
  if (here.summary && (!there.summary || (was && there.summary === was.summary && here.summary !== was.summary))) {
    out = setSummary(out, here.summary);
  }
  const notes = mergeNotes(was?.notes, here.notes, there.notes);
  return notes === parseNote(out).notes ? out : setNotes(out, notes);
}
